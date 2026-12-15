import re
import numpy as np
import plotly.graph_objects as go
from plotly.subplots import make_subplots
import xraylib as xrl
import scipy.ndimage as nd

# Hydrate (adduct) separators: CuSO4·5H2O, CuSO4*5H2O. A plain "." is also
# the decimal point of Li0.5CoO2, so it separates an adduct only where it
# cannot be one: after a letter or ")" (X.2NaCl), before a letter or "("
# (AlCl3.NH3), or before water at the end (CuSO4.5H2O; see split_formula).
HYDRATE_SEPARATORS = "·•⋅*"
_ADDUCT_DOT = re.compile(r"(?<=[A-Za-z)\]])\.|\.(?=[A-Za-z(\[])")
_WATER_DOT = re.compile(r"\.(\d+(?:\.\d+)?)?([HD]2O|\([HD]2O\))$")
_MULTIPLIER = re.compile(r"(\d+(?:\.\d+)?)?(.*)$", re.S)


def split_formula(formula: str):
    """[(multiplier, group), ...] for a formula: the main part first (with an
    empty multiplier), then each hydrate part. CuSO4.5H2O, CuSO4·5H2O and
    CuSO4*5H2O all give [("", "CuSO4"), ("5", "H2O")], and a count applies to
    the whole group after it: AlCl3.NH3 gives [("", "AlCl3"), ("", "NH3")] and
    X.2NaCl [("", "X"), ("2", "NaCl")]. Li0.5CoO2 stays one part. Raises
    ValueError for a form it cannot read, rather than letting xraylib take
    CuSO4.5H2O as CuSO4.5 + H2O."""
    text = formula.strip()
    for sep in HYDRATE_SEPARATORS[1:]:
        text = text.replace(sep, HYDRATE_SEPARATORS[0])
    text = _ADDUCT_DOT.sub(HYDRATE_SEPARATORS[0], text)
    pieces = text.split(HYDRATE_SEPARATORS[0])
    parts = []
    for i, piece in enumerate(pieces):
        multiplier, group = ("", piece) if i == 0 else _MULTIPLIER.match(piece).groups()
        # A digit "." digit before water is a hydrate dot, not a decimal point,
        # optionally with a count: CuSO4.5H2O, CaSO4.0.5H2O, AlCl3.NH3.5H2O.
        water = _WATER_DOT.search(group)
        if water and water.start() > 0:
            parts += [(multiplier or "", group[:water.start()]),
                      (water.group(1) or "", water.group(2))]
        else:
            parts.append((multiplier or "", group))
    for multiplier, group in parts:
        if not group or (multiplier and float(multiplier) <= 0):
            raise ValueError(f"Cannot read the formula {formula!r}: write a hydrate as CuSO4·5H2O, "
                             "CuSO4*5H2O or CuSO4(H2O)5.")
        # Any "." left must be a decimal point, as in Li0.5CoO2.
        if not group.isascii() or re.search(r"(?<!\d)\.|\.(?!\d)", group):
            raise ValueError(f"Cannot read the formula {formula!r}: use element symbols, numbers and "
                             "parentheses, and write a hydrate as CuSO4·5H2O, CuSO4*5H2O or CuSO4(H2O)5.")
    return parts


def to_xraylib(formula: str) -> str:
    """The formula in the form xraylib parses: hydrate parts in parentheses."""
    parts = split_formula(formula)
    return parts[0][1] + "".join(f"({group}){multiplier}" for multiplier, group in parts[1:])


def _group_latex(group: str) -> str:
    out = []
    subscript = False   # a number after an element or ")" is a subscript
    for element, number, other in re.findall(r"([A-Z][a-z]*)|(\d+(?:\.\d+)?)|(.)", group):
        if element:
            out.append(f"\\text{{{element}}}")
            subscript = True
        elif number:
            out.append(f"_{{{number}}}" if subscript else number)
            subscript = False
        else:
            out.append(other)
            subscript = other in ")]"
    return "".join(out)


def formula_to_latex(formula: str) -> str:
    """
    Converts a chemical formula string (e.g., "CH2CF2", "Ca(OH)2",
    "CuSO4·5H2O") into a LaTeX-compatible string, keeping its parentheses.
    """
    try:
        parts = split_formula(formula)
    except ValueError:
        parts = [("", formula)]
    head = _group_latex(parts[0][1])
    return head + "".join(f"\\cdot {multiplier}{_group_latex(group)}" for multiplier, group in parts[1:])

def interpolate(img, zoom=3, order=1):
    return nd.zoom(img, zoom=zoom, order=order)

# Half-width in eV of the window the edge jump is read over.
JUMP_HALF_WIDTH = 5.0

def interpolate(img, zoom=3, order=1):
    return nd.zoom(img, zoom=zoom, order=order)

class MaterialAbs:
    def __init__(self, compounds_info, element, edge='K'):
        self.compounds_info = compounds_info
        self.element = element
        self.edge = edge
        self.printlst = {}

        # Determine the atomic number of the element
        Z = xrl.SymbolToAtomicNumber(self.element)

        # Map the edge type to the corresponding xraylib shell constant
        edge_map = {
            "K": xrl.K_SHELL,
            "L1": xrl.L1_SHELL,
            "L2": xrl.L2_SHELL,
            "L3": xrl.L3_SHELL
        }

        if self.edge not in edge_map:
            raise ValueError(f"Invalid edge type: {self.edge}. Choose from 'K', 'L1', 'L2', or 'L3'.")

        # Get the edge energy in keV
        self.edge_value = xrl.EdgeEnergy(Z, edge_map[self.edge]) * 1000  # Convert to eV
        # The element's other edges, so the jump window never takes in one
        # of them: Fe L3 and L2 are 13 eV apart, Ca's under 4.
        self.other_edges = []
        for shell in edge_map.values():
            try:
                energy = xrl.EdgeEnergy(Z, shell) * 1000
            except ValueError:
                continue
            if energy > 0 and abs(energy - self.edge_value) > 1e-6:
                self.other_edges.append(energy)

        # Set up the energy range for the calculations
        self.energy = np.arange(max(100, self.edge_value - 500), self.edge_value + 500) / 1000  # in keV

    def jump_window(self):
        """(E1, E2) in eV just below and above the edge, for the edge jump:
        JUMP_HALF_WIDTH either side, but never past halfway to another edge of
        the same element, whose own jump would otherwise be added in. A few eV
        either side, not a single point, because xraylib's tabulated step can
        sit up to about 4 eV off the nominal edge energy."""
        lo = self.edge_value - JUMP_HALF_WIDTH
        hi = self.edge_value + JUMP_HALF_WIDTH
        for other in self.other_edges:
            middle = (self.edge_value + other) / 2
            if other < self.edge_value:
                lo = max(lo, middle)
            else:
                hi = min(hi, middle)
        return lo, hi

    def edge_jump_calc(self, E1=None, E2=None):
        mask = np.s_[:] if E1 is None else ~np.ma.masked_outside(self.energy * 1000, E1, E2).mask
        self.window_mask = mask
        # Handle cases where mask might be empty or all false if range is invalid
        if np.any(mask):
            self.abs_max = self.abs_total[mask].max()
            self.abs_min = self.abs_total[mask].min()
        else:
             # Fallback if range is bad
            self.abs_max = self.abs_total.max()
            self.abs_min = self.abs_total.min()

        # The jump is taken over the narrow window only; max - min over the
        # whole +-50 eV summed neighbouring L edges (Fe L3 and L2 both 1.25
        # instead of about 0.5 and 0.4).
        J1, J2 = self.jump_window()
        jump_mask = ~np.ma.masked_outside(self.energy * 1000, J1, J2).mask
        if np.count_nonzero(jump_mask) < 2:
            jump_mask = mask
        self.jump_mask = jump_mask
        if np.any(jump_mask):
            jumps = self.abs_total[jump_mask]
            self.edge_jump = jumps.max() - jumps.min()
        else:
            self.edge_jump = self.abs_max - self.abs_min
        self.printlst.update({
            "01_abs_max": f"Abs Max. is {self.abs_max:.3f}",
            "02_abs_min": f"Abs Min. is {self.abs_min:.3f}",
            "03_abs_edge_jump": f"Abs edge jump is {self.edge_jump:.3f}"
        })
        return self.edge_jump

    def abs_calc(self):
        self.abs_total = np.zeros_like(self.energy)
        self.compound_name_all_latex = "$$"
        self.compound_name_all = ""

        # Validate compounds_info structure
        if not self.compounds_info:
             raise ValueError("No compounds information provided")

        for compound_info in self.compounds_info:
            compound = compound_info["compound"]
            area_density = compound_info["area_density"]

            # Use formula_to_latex to generate LaTeX formula from the compound string
            compound_latex = formula_to_latex(compound)
            
            # Calculate absorption
            # Ensure proper types for xraylib
            try:
                # xrl.CS_Total_CP expects string compound and energy in keV
                # We vectorize it over self.energy
                # However, xraylib isn't naturally vectorized for the first argument, but is for second? 
                # Actually in the original code: [xrl.CS_Total_CP(compound, E) * area_density for E in self.energy]
                # This is a list comprehension, so it's fine.
                # Keep the curve per unit area density too: absorption is linear
                # in area density, so suggest() can rescale without re-querying xraylib.
                parsed = to_xraylib(compound)
                compound_info["abs_unit"] = np.array([xrl.CS_Total_CP(parsed, float(E)) for E in self.energy])
                compound_info["abs"] = compound_info["abs_unit"] * float(area_density)
                self.abs_total += compound_info["abs"]
            except Exception as e:
                print(f"Error calculating for {compound}: {e}")
                raise e

            # Append LaTeX-formatted compound to title strings
            self.compound_name_all_latex += f"{area_density * 1000:.1f}\\,\\frac{{mg}}{{cm^2}}\\, {compound_latex} + "
            self.compound_name_all += f"{area_density * 1000:.1f} mg/cm² {compound} + "

        # Remove the trailing " + " from the final string
        self.compound_name_all_latex = self.compound_name_all_latex.rstrip(" + ") + "$$"
        self.compound_name_all = self.compound_name_all.rstrip(" + ")

        # Store details in the print list
        self.printlst["00_compounds_info"] = "=" * 80 + f"\n {self.compound_name_all} \n" + "=" * 80
        
        # Calculate the edge jump
        E1 = self.edge_value - 50
        if E1 < 0:
            E1 = 100
        E2 = self.edge_value + 50
        self.edge_jump_calc(E1=E1, E2=E2)
        
        # Calculate the transmission
        self.transmitted_percentage = np.exp(-self.abs_total) * 100
        return self.abs_total

    def suggest(self, jump_target=1.0, abs_limit=4.0):
        """Rescale the stack so the edge jump hits jump_target, then report how
        much of the rest fits under abs_limit. Compounds containing the edge
        element ("absorber") scale together as one group; the others ("matrix")
        form the second group. Absorption is linear in area density, so the
        edge jump is affine in the absorber scale once the absorber dominates
        the window, and the matrix cap is a closed-form minimum over energies.
        Returns None when nothing in the stack contains the element."""
        Z = xrl.SymbolToAtomicNumber(self.element)
        mask = self.jump_mask       # where the edge jump is read
        window = self.window_mask   # where absorption must stay under abs_limit
        roles = []
        for info in self.compounds_info:
            try:
                elements = xrl.CompoundParser(to_xraylib(info["compound"]))["Elements"]
            except Exception:
                elements = ()
            roles.append("absorber" if Z in elements else "matrix")

        zero = np.zeros_like(self.energy)
        A = sum((info["abs"] for info, r in zip(self.compounds_info, roles) if r == "absorber"), zero)
        M = sum((info["abs"] for info, r in zip(self.compounds_info, roles) if r == "matrix"), zero)
        if not np.any(A > 0):
            return None

        def jump(k):
            total = k * A + M
            return total[mask].max() - total[mask].min()

        # Two points give the slope; a few corrections absorb the small
        # nonlinearity from the matrix's own slope across the window.
        j1, j2 = jump(1.0), jump(2.0)
        slope = j2 - j1
        if slope <= 0:
            return None
        k = 1.0 + (jump_target - j1) / slope
        for _ in range(5):
            k = max(k, 0.0)
            err = jump(k) - jump_target
            if abs(err) < 1e-6:
                break
            k -= err / slope
        k = float(k)

        # Largest matrix scale m with max(k*A + m*M) <= abs_limit over the window.
        m = None
        if np.any(M[window] > 0):
            headroom = abs_limit - k * A[window]
            with np.errstate(divide="ignore", invalid="ignore"):
                ratios = np.where(M[window] > 0, headroom / M[window], np.inf)
            m = max(float(ratios.min()), 0.0)

        compounds = []
        for info, r in zip(self.compounds_info, roles):
            scale = k if r == "absorber" else m
            current = float(info["area_density"])
            compounds.append({
                "compound": info["compound"],
                "role": r,
                "area_density": current,
                "suggested_area_density": None if scale is None else current * scale,
            })

        total = k * A + (m if m is not None else 1.0) * M
        return {
            "jump_target": jump_target,
            "abs_limit": abs_limit,
            "absorber_scale": k,
            "matrix_scale": m,
            "edge_jump": float(jump(k)),
            "abs_max": float(total[window].max()),
            "compounds": compounds,
        }

    def plot(self, plot_transmission=True, fontsize=14, show_label=True, width=800, height=500, abs_edge='', **kwargs):
        fig = make_subplots(
            rows=1, cols=1, 
            shared_xaxes=True,
            specs=[[{"secondary_y": True}]]
        )

        # Absorption spectrum (primary y-axis)
        fig.add_trace(go.Scatter(
            x=self.energy * 1000, 
            y=self.abs_total, 
            mode='lines', 
            name='X-ray Absorption',  
            line=dict(width=4, color='rgba(0, 0, 128, 0.7)'),
            **kwargs
        ), row=1, col=1, secondary_y=False)

        if plot_transmission:
            fig.add_trace(go.Scatter(
                x=self.energy * 1000, 
                y=self.transmitted_percentage, 
                mode='lines', 
                name='X-ray Transmission',  
                line=dict(
                    width=1.5, 
                    color='rgba(128, 0, 128, 0.7)',  
                    dash='dashdot'
                ),  
                **kwargs
            ), row=1, col=1, secondary_y=True)

        # Customize layout with dual y-axes
        fig.update_layout(
            autosize=True, # Use responsive size for web
            # width=width, # Let frontend handle size
            # height=height,
            xaxis_title="Energy (eV)",
            # title=self.compound_name_all_latex, # Title might be better handled by frontend UI
            title_font=dict(size=fontsize + 2),
            paper_bgcolor='white',
            plot_bgcolor='white',
            margin=dict(l=60, r=60, t=60, b=60),
            font=dict(family="Arial, sans-serif", size=fontsize),
            hovermode="x",
            showlegend=show_label
        )

        fig.update_yaxes(
            title_text="Absorption", 
            showgrid=True, 
            gridcolor='LightGray', 
            zeroline=False, 
            tickfont=dict(size=fontsize),
            range=[self.abs_min - 0.1, self.abs_max + 0.1],
            secondary_y=False
        )

        fig.update_yaxes(
            title_text="Transmission (%)", 
            showgrid=False, 
            tickfont=dict(size=fontsize),
            secondary_y=True
        )

        fig.update_xaxes(
            showgrid=True, 
            gridcolor='LightGray', 
            zeroline=False, 
            tickfont=dict(size=fontsize),
            range=[self.edge_value - 50, self.edge_value + 100]
        )

        if show_label:
            fig.update_layout(legend=dict(
                orientation="h",
                x=0.5, y=1.05,
                xanchor="center", yanchor="bottom",
                bgcolor='rgba(255, 255, 255, 0.7)',
            ))
        
        return fig


def shared_suggest(edges, jump_target=1.0, abs_limit=4.0):
    """One loading for every edge at once: scale every compound that holds any
    of the edge elements by one common factor s, keep the others as entered,
    and pick s so the worst edge jump is as close to jump_target as it can be
    (on a log scale, so 0.5 and 2.0 are equally far from 1.0) while no edge
    goes over abs_limit. edges holds (MaterialAbs, per-compound absorption
    curves) pairs, the curves taken right after that edge's abs_calc(): every
    MaterialAbs writes its curves into the same compound dicts, so by now they
    hold only the last edge's. Returns None when fewer than two edges are given or no compound holds any
    edge element."""
    if len(edges) < 2:
        return None
    infos = edges[0][0].compounds_info
    zs = {xrl.SymbolToAtomicNumber(m.element) for m, _ in edges}
    roles = []
    for info in infos:
        try:
            elements = set(xrl.CompoundParser(to_xraylib(info["compound"]))["Elements"])
        except Exception:
            elements = set()
        roles.append("absorber" if elements & zs else "matrix")
    if "absorber" not in roles:
        return None

    parts = []
    for mat, curves in edges:
        # The jump is read over the narrow window at the edge, the maximum
        # absorption over the whole window around it.
        split = []
        for mask in (mat.jump_mask, mat.window_mask):
            zero = np.zeros_like(mat.energy[mask])
            A = sum((curve[mask] for curve, r in zip(curves, roles) if r == "absorber"), zero)
            M = sum((curve[mask] for curve, r in zip(curves, roles) if r == "matrix"), zero)
            split.append((A, M))
        parts.append((mat, split[0], split[1]))

    # Absorption is linear in each compound's area density, so every edge is
    # s*A + M; a log grid over four decades is fine enough for a sample recipe.
    scales = np.geomspace(1e-2, 1e2, 4001)
    best = None
    for s in scales:
        jumps = [float((s * A + M).max() - (s * A + M).min()) for _, (A, M), _ in parts]
        maxes = [float((s * A + M).max()) for _, _, (A, M) in parts]
        if max(maxes) > abs_limit:
            break  # every edge only absorbs more as s grows
        if min(jumps) <= 0:
            continue
        miss = max(abs(np.log(j / jump_target)) for j in jumps)
        if best is None or miss < best[0]:
            best = (miss, float(s), jumps, maxes)
    if best is None:
        return None
    _, s, jumps, maxes = best

    compounds = []
    for info, r in zip(infos, roles):
        current = float(info["area_density"])
        compounds.append({
            "compound": info["compound"],
            "role": r,
            "area_density": current,
            "suggested_area_density": current * s if r == "absorber" else None,
        })
    return {
        "jump_target": jump_target,
        "abs_limit": abs_limit,
        "absorber_scale": s,
        "matrix_scale": None,
        "compounds": compounds,
        "edges": [{"element": m.element, "edge": m.edge, "edge_jump": j, "abs_max": x}
                  for (m, _, _), j, x in zip(parts, jumps, maxes)],
    }
