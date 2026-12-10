from flask import Flask, request, jsonify
from core import MaterialAbs, shared_suggest
import xraylib as xrl
import json
import logging
import math
import re
import tempfile
from contextlib import contextmanager

import os
try:
    import fcntl
except ImportError:  # Windows: a local run has a single writer anyway
    fcntl = None
try:
    from flask_cors import CORS
except ImportError:
    CORS = None

# Serve static files from the React app build folder
app = Flask(__name__, static_folder="../frontend/dist", static_url_path="/")
if CORS:
    CORS(app)
logging.basicConfig(level=logging.INFO)

# --- Likes Storage ---
# The likes counter is the app's only mutable state. In a deployment it lives
# outside the release tree (XASPREP_DATA_DIR, see ops/deploy.sh) so a redeploy
# cannot reset it; locally it stays next to this file.
DATA_DIR = os.environ.get('XASPREP_DATA_DIR') or os.path.dirname(__file__)
LIKES_FILE = os.path.join(DATA_DIR, 'likes.json')

def get_likes_count():
    """Read the current likes count from file."""
    try:
        if os.path.exists(LIKES_FILE):
            with open(LIKES_FILE, 'r') as f:
                data = json.load(f)
                return data.get('count', 0)
    except Exception as e:
        logging.error(f"Error reading likes: {e}")
    return 0

@contextmanager
def likes_lock():
    """Hold the likes file for one read-modify-write. The host runs several
    gunicorn workers, and two likes read at once would otherwise both write
    the same count, losing one."""
    if fcntl is None:
        yield
        return
    with open(LIKES_FILE + '.lock', 'a') as handle:
        fcntl.flock(handle, fcntl.LOCK_EX)
        try:
            yield
        finally:
            fcntl.flock(handle, fcntl.LOCK_UN)

def save_likes_count(count):
    """Save the likes count to file. It is written beside the file and moved
    into place, so a reader never sees it half written: truncating it in place
    let a read in that moment return 0, which the next like then saved as 1."""
    try:
        fd, tmp = tempfile.mkstemp(dir=DATA_DIR, prefix='.likes-', suffix='.tmp')
        try:
            with os.fdopen(fd, 'w') as f:
                json.dump({'count': max(0, count)}, f)
            os.replace(tmp, LIKES_FILE)
        except BaseException:
            os.unlink(tmp)
            raise
        return True
    except Exception as e:
        logging.error(f"Error saving likes: {e}")
        return False

class BadInput(ValueError):
    """A request the API answers with 400, saying which value is wrong."""

def json_object():
    data = request.get_json(silent=True)
    if not isinstance(data, dict):
        raise BadInput("Send a JSON object.")
    return data

def finite_number(data, key, default, positive=False):
    try:
        value = float(data.get(key, default))
    except (TypeError, ValueError):
        raise BadInput(f"{key} must be a number.") from None
    if not math.isfinite(value) or (positive and value <= 0):
        raise BadInput(f"{key} must be a {'positive ' if positive else ''}finite number.")
    return value

SHELL_MAP = {
    "K": xrl.K_SHELL,
    "L1": xrl.L1_SHELL,
    "L2": xrl.L2_SHELL,
    "L3": xrl.L3_SHELL
}

@app.route('/')
def index():
    return app.send_static_file('index.html')

@app.route('/healthz')
def healthz():
    """Liveness probe for the deploy scripts: proves the process answers and
    that xraylib is importable and working, not merely that the port is open."""
    try:
        cu_k_kev = xrl.EdgeEnergy(29, xrl.K_SHELL)
        if not 8.9 < cu_k_kev < 9.1:
            raise ValueError(f"unexpected Cu K edge energy {cu_k_kev}")
    except Exception as e:
        logging.error(f"healthz failed: {e}")
        return jsonify({"ok": False, "error": str(e)}), 503
    return jsonify({"ok": True})

@app.route('/api/calculate', methods=['POST'])
def calculate():
    try:
        data = json_object()
        compounds = data.get('compounds', [])
        edges = data.get('edges', [])
        if not isinstance(compounds, list) or not isinstance(edges, list) \
                or not all(isinstance(e, dict) for e in edges):
            raise BadInput("compounds and edges must be lists, and each edge an object.")
        # A target of 0 or less, or NaN, made a negative or NaN absorber mass,
        # and NaN is not valid JSON in the reply.
        jump_target = finite_number(data, 'jump_target', 1.0, positive=True)
        abs_limit = finite_number(data, 'abs_limit', 4.0, positive=True)

        results = []
        mats = []

        for edge_cfg in edges:
            element = edge_cfg.get('element')
            edge_type = edge_cfg.get('edge_type')
            
            try:
                # MaterialAbs expects [{'compound': str, 'area_density': float}]
                mat = MaterialAbs(compounds, element, edge_type)
                mat.abs_calc()
                
                # Generate plot figure
                fig = mat.plot(abs_edge=f'{mat.element} {mat.edge}')
                
                # Convert to JSON
                plot_json = json.loads(fig.to_json())

                # The suggestion is advisory: a stack without the edge element
                # still gets its plot, just no recommended masses.
                try:
                    suggestion = mat.suggest(jump_target=jump_target, abs_limit=abs_limit)
                except Exception as e:
                    logging.warning(f"suggest failed for {element} {edge_type}: {e}")
                    suggestion = None

                results.append({
                    "element": element,
                    "edge": edge_type,
                    "plot": plot_json,
                    "edge_jump": getattr(mat, 'edge_jump', 0),
                    "abs_max": getattr(mat, 'abs_max', 0),
                    "edge_value": getattr(mat, 'edge_value', 0),
                    "compound_latex": getattr(mat, 'compound_name_all_latex', ""),
                    "suggestion": suggestion
                })
                mats.append((mat, [info["abs"].copy() for info in mat.compounds_info]))
            except Exception as e:
                logging.error(f"Error calculating {element} {edge_type}: {e}")
                results.append({
                    "element": element,
                    "edge": edge_type,
                    "error": str(e)
                })

        # One recipe that serves every edge, beside the per-edge ones.
        try:
            shared = shared_suggest(mats, jump_target=jump_target, abs_limit=abs_limit)
        except Exception as e:
            logging.warning(f"shared suggestion failed: {e}")
            shared = None
        return jsonify({"results": results, "shared_suggestion": shared})

    except BadInput as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        logging.error(f"Global error: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/api/elements', methods=['GET'])
def get_elements():
    elements = []
    for Z in range(1, 101):
        try:
             sym = xrl.AtomicNumberToSymbol(Z)
             elements.append({"symbol": sym, "atomic_number": Z})
        except:
            pass
    return jsonify(elements)

@app.route('/api/auto_edges', methods=['POST'])
def auto_edges():
    try:
        data = json_object()
        compound = data.get('compound', '')
        if not isinstance(compound, str):
            raise BadInput("compound must be text.")
        min_e = finite_number(data, 'min_energy', 4.0)
        max_e = finite_number(data, 'max_energy', 30.0)
        
        # Regex to extract all element symbols like Li, Ni, Mn, Co, O
        elements = list(set(re.findall(r'[A-Z][a-z]*', compound)))
        
        edges = []
        for el in elements:
            try:
                Z = xrl.SymbolToAtomicNumber(el)
                for edge_name, edge_val in SHELL_MAP.items():
                    try:
                        energy_kev = xrl.EdgeEnergy(Z, edge_val)
                        if min_e <= energy_kev <= max_e:
                            edges.append({
                                "element": el,
                                "type": edge_name,
                                "energy": energy_kev
                            })
                    except Exception:
                        pass
            except Exception:
                pass
                
        # Sort edges by descending energy or ascending energy
        edges = sorted(edges, key=lambda x: x['energy'])
        return jsonify({"edges": edges})
    except BadInput as e:
        return jsonify({"error": str(e)}), 400
    except Exception as e:
        logging.error(f"Error auto_edges: {e}")
        return jsonify({"error": str(e)}), 500

@app.route('/api/likes', methods=['GET'])
def get_likes():
    """Get the current likes count."""
    return jsonify({"count": get_likes_count()})

@app.route('/api/likes', methods=['POST'])
def update_likes():
    """Update the likes count (increment or decrement)."""
    try:
        data = request.get_json(silent=True) or {}
        if not isinstance(data, dict):
            return jsonify({"error": "Send a JSON object."}), 400
        action = data.get('action', 'like')  # 'like' or 'unlike'
        
        if action not in ('like', 'unlike'):
            return jsonify({"error": "Invalid action"}), 400

        with likes_lock():
            current_count = get_likes_count()
            if action == 'like':
                new_count = current_count + 1
            else:
                new_count = max(0, current_count - 1)
            save_likes_count(new_count)
        return jsonify({"count": new_count})
    except Exception as e:
        logging.error(f"Error updating likes: {e}")
        return jsonify({"error": str(e)}), 500

if __name__ == '__main__':
    # The development server only: its debugger runs code for whoever can
    # reach it, so it stays on this machine. The host serves through gunicorn.
    app.run(host='127.0.0.1', port=5002, debug=True)

