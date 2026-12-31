// artery-level-pack compiles a `.level.json` into the one description of space a game uses.
// Movement, sight, shots, pathfinding and the Studio overlay all read the same solids and cells,
// so a prop can't stop a player's feet and let a bullet through.
//
// World metres, +Y up. Cell (0,0) starts at the level's own minX,minZ, wherever that is.
package main

import (
	"bytes"
	"encoding/json"
	"errors"
	"flag"
	"fmt"
	"math"
	"os"
	"path/filepath"
	"slices"
)

const (
	schema     = "artery.level.v3"
	wallHeight = 3.0
	maxCells   = 1 << 18
	// The core's flow field is a fixed 64x32 grid of one metre cells with a movable origin.
	coreCols, coreRows = 64, 32
	// Far less than a millimetre, so an edge that lands on a cell line stays there after a move.
	eps = 1e-6
)

var rules = []string{"move", "sight", "shot"}

// RampSpec rises between the first two marks, stays flat to the third and falls to the fourth.
// Write x0 to x3 with zMin and zMax for one that climbs along X. For either axis, write
// axis, climb (four marks) and across (its two sides).
type RampSpec struct {
	ID     string    `json:"id"`
	X0     float64   `json:"x0"`
	X1     float64   `json:"x1"`
	X2     float64   `json:"x2"`
	X3     float64   `json:"x3"`
	ZMin   float64   `json:"zMin"`
	ZMax   float64   `json:"zMax"`
	Axis   string    `json:"axis,omitempty"`
	Climb  []float64 `json:"climb,omitempty"`
	Across []float64 `json:"across,omitempty"`
	YTop   float64   `json:"yTop"`
}

// Ramp is a RampSpec with every default filled in. Base is the ground it stands on.
type Ramp struct {
	ID     string     `json:"id"`
	Axis   string     `json:"axis"`
	Climb  [4]float64 `json:"climb"`
	Across [2]float64 `json:"across"`
	Base   float64    `json:"base"`
	Top    float64    `json:"top"`
}

// ObstacleSpec is a box standing on the ground. Height defaults to a wall, Floor to the ground
// under it, and Blocks to everything.
type ObstacleSpec struct {
	ID       string   `json:"id"`
	MinX     float64  `json:"minX"`
	MinZ     float64  `json:"minZ"`
	MaxX     float64  `json:"maxX"`
	MaxZ     float64  `json:"maxZ"`
	Floor    *float64 `json:"floor,omitempty"`
	Height   *float64 `json:"height,omitempty"`
	Material string   `json:"material,omitempty"`
	Blocks   []string `json:"blocks,omitempty"`
}

type ZoneSpec struct {
	ID       string     `json:"id"`
	Kind     string     `json:"kind"` // cover | checkpoint | hazard | dialogue
	Tag      int        `json:"tag"`
	Min      [3]float64 `json:"min"`
	Max      [3]float64 `json:"max"`
	ValuePct int        `json:"valuePct"`
}

type LevelManifest struct {
	ID        string         `json:"id"`
	Title     string         `json:"title"`
	BoundsXZ  [4]float64     `json:"boundsXZ"`
	CellSize  float64        `json:"cellSize,omitempty"`
	GroundY   float64        `json:"groundY,omitempty"` // height of the lowest floor
	Ramps     []RampSpec     `json:"ramps"`
	Obstacles []ObstacleSpec `json:"obstacles"`
	Zones     []ZoneSpec     `json:"zones"`
}

type Grid struct {
	Origin   [2]float64 `json:"origin"`
	CellSize float64    `json:"cellSize"`
	Cols     int        `json:"cols"`
	Rows     int        `json:"rows"`
}

// Solid is an obstacle with every default filled in.
type Solid struct {
	ID       string  `json:"id"`
	MinX     float64 `json:"minX"`
	MinZ     float64 `json:"minZ"`
	MaxX     float64 `json:"maxX"`
	MaxZ     float64 `json:"maxZ"`
	Floor    float64 `json:"floor"`
	Top      float64 `json:"top"`
	Material string  `json:"material"`
	Move     bool    `json:"move"`
	Sight    bool    `json:"sight"`
	Shot     bool    `json:"shot"`
}

// Cell is one occupied square. Where solids overlap, it spans all of them and names each one.
type Cell struct {
	Col      int      `json:"c"`
	Row      int      `json:"r"`
	Floor    float64  `json:"floor"`
	Top      float64  `json:"top"`
	Material string   `json:"material"`
	Move     bool     `json:"move"`
	Sight    bool     `json:"sight"`
	Shot     bool     `json:"shot"`
	Solids   []string `json:"solids"`
}

type CompiledLevel struct {
	Schema     string        `json:"schema"`
	ID         string        `json:"id"`
	Title      string        `json:"title"`
	NavGrid    [2]int        `json:"navGrid"`
	BlockedCnt int           `json:"blockedCells"`
	RampCnt    int           `json:"rampCount"`
	ZoneCnt    int           `json:"zoneCount"`
	Grid       Grid          `json:"grid"`
	GroundY    float64       `json:"groundY"`
	Ramps      []Ramp        `json:"ramps"`
	Solids     []Solid       `json:"solids"`
	Cells      []Cell        `json:"cells"`
	Source     LevelManifest `json:"manifest"`
}

func finite(values ...float64) bool {
	for _, v := range values {
		if math.IsNaN(v) || math.IsInf(v, 0) {
			return false
		}
	}
	return true
}

func resolveRamp(r RampSpec, base float64) (Ramp, error) {
	out := Ramp{ID: r.ID, Axis: "x", Climb: [4]float64{r.X0, r.X1, r.X2, r.X3}, Across: [2]float64{r.ZMin, r.ZMax}, Base: base, Top: r.YTop}
	if r.Axis != "" || r.Climb != nil || r.Across != nil {
		if r.Axis != "x" && r.Axis != "z" || len(r.Climb) != 4 || len(r.Across) != 2 {
			return out, fmt.Errorf("ramp %q needs an axis of x or z, four climb marks and two across", r.ID)
		}
		if r.X0 != 0 || r.X1 != 0 || r.X2 != 0 || r.X3 != 0 || r.ZMin != 0 || r.ZMax != 0 {
			return out, fmt.Errorf("ramp %q mixes climb with x0 to x3, use one or the other", r.ID)
		}
		out.Axis, out.Climb, out.Across = r.Axis, [4]float64(r.Climb), [2]float64(r.Across)
	}
	c := out.Climb
	if !finite(append(c[:], out.Across[0], out.Across[1], out.Top)...) || !(c[0] <= c[1] && c[1] <= c[2] && c[2] <= c[3]) || c[0] == c[3] || out.Across[0] >= out.Across[1] {
		return out, fmt.Errorf("invalid ramp bounds on %q", r.ID)
	}
	if out.Top <= base {
		return out, fmt.Errorf("ramp %q has to end above the ground at %g", r.ID, base)
	}
	return out, nil
}

// groundAt matches nav_sample_height_q in core/src/nav_level.blood for ramps along X from zero.
func groundAt(ramps []Ramp, ground, x, z float64) float64 {
	best := ground
	for _, r := range ramps {
		along, side := x, z
		if r.Axis == "z" {
			along, side = z, x
		}
		c := r.Climb
		if side < r.Across[0] || side > r.Across[1] || along < c[0] || along > c[3] {
			continue
		}
		t := 1.0
		if along < c[1] {
			t = (along - c[0]) / (c[1] - c[0])
		} else if along > c[2] {
			t = (c[3] - along) / (c[3] - c[2])
		}
		best = math.Max(best, r.Base+(r.Top-r.Base)*t)
	}
	return best
}

// A prop on a slope starts at the lowest ground it covers, so nothing slips under it.
func groundUnder(ramps []Ramp, ground float64, o ObstacleSpec) float64 {
	low := math.Inf(1)
	for i := 0; i <= 4; i++ {
		for j := 0; j <= 4; j++ {
			x := o.MinX + (o.MaxX-o.MinX)*float64(i)/4
			z := o.MinZ + (o.MaxZ-o.MinZ)*float64(j)/4
			low = math.Min(low, groundAt(ramps, ground, x, z))
		}
	}
	return low
}

func makeGrid(b [4]float64, size float64) (Grid, error) {
	if !finite(b[:]...) || b[2]-b[0] <= eps || b[3]-b[1] <= eps {
		return Grid{}, errors.New("boundsXZ must be [minX, minZ, maxX, maxZ] with some size to it")
	}
	if size == 0 {
		size = 1
	}
	if !finite(size) || size < 0.05 {
		return Grid{}, errors.New("cellSize must be at least 0.05 metres")
	}
	cols, rows := math.Ceil((b[2]-b[0])/size-eps), math.Ceil((b[3]-b[1])/size-eps)
	if cols*rows > maxCells {
		return Grid{}, fmt.Errorf("%.0f by %.0f cells is too many, raise cellSize", cols, rows)
	}
	return Grid{Origin: [2]float64{b[0], b[1]}, CellSize: size, Cols: int(cols), Rows: int(rows)}, nil
}

// span is the half-open run of cells an interval covers. A wall that ends on a cell line stops there.
func span(lo, hi, origin, size float64, n int) (int, int) {
	first := int(math.Floor((lo-origin)/size + eps))
	end := int(math.Ceil((hi-origin)/size - eps))
	return max(first, 0), min(end, n)
}

func compile(lvl LevelManifest) (CompiledLevel, error) {
	fail := func(format string, args ...any) (CompiledLevel, error) {
		return CompiledLevel{}, fmt.Errorf(format, args...)
	}
	grid, err := makeGrid(lvl.BoundsXZ, lvl.CellSize)
	if err != nil {
		return CompiledLevel{}, err
	}
	if !finite(lvl.GroundY) {
		return fail("groundY has to be a number")
	}
	ramps := []Ramp{}
	for _, spec := range lvl.Ramps {
		r, err := resolveRamp(spec, lvl.GroundY)
		if err != nil {
			return CompiledLevel{}, err
		}
		ramps = append(ramps, r)
	}
	for _, z := range lvl.Zones {
		if !slices.Contains([]string{"cover", "checkpoint", "hazard", "dialogue"}, z.Kind) {
			return fail("zone %q has an unknown kind %q", z.ID, z.Kind)
		}
		for i := range z.Min {
			if !finite(z.Min[i], z.Max[i]) || z.Min[i] >= z.Max[i] {
				return fail("zone %q has no size", z.ID)
			}
		}
	}

	seen := map[string]bool{}
	solids := []Solid{}
	index := map[[2]int]int{}
	cells := []Cell{}
	for _, o := range lvl.Obstacles {
		if o.ID == "" || seen[o.ID] {
			return fail("every obstacle needs its own id, check %q", o.ID)
		}
		seen[o.ID] = true
		if !finite(o.MinX, o.MinZ, o.MaxX, o.MaxZ) || o.MinX >= o.MaxX || o.MinZ >= o.MaxZ {
			return fail("invalid obstacle AABB on %q", o.ID)
		}
		b := lvl.BoundsXZ
		if o.MaxX <= b[0] || o.MinX >= b[2] || o.MaxZ <= b[1] || o.MinZ >= b[3] {
			return fail("obstacle %q is outside boundsXZ", o.ID)
		}
		s := Solid{ID: o.ID, MinX: o.MinX, MinZ: o.MinZ, MaxX: o.MaxX, MaxZ: o.MaxZ, Material: o.Material}
		if s.Material == "" {
			s.Material = "default"
		}
		height := wallHeight
		if o.Height != nil {
			height = *o.Height
		}
		if o.Floor != nil {
			s.Floor = *o.Floor
		} else {
			s.Floor = groundUnder(ramps, lvl.GroundY, o)
		}
		s.Top = s.Floor + height
		if !finite(s.Floor, s.Top) || height <= 0 {
			return fail("obstacle %q needs a height above zero", o.ID)
		}
		blocks := o.Blocks
		if blocks == nil {
			blocks = rules
		}
		for _, rule := range blocks {
			switch rule {
			case "move":
				s.Move = true
			case "sight":
				s.Sight = true
			case "shot":
				s.Shot = true
			default:
				return fail("obstacle %q blocks %q, expected move, sight or shot", o.ID, rule)
			}
		}
		solids = append(solids, s)

		c0, c1 := span(s.MinX, s.MaxX, grid.Origin[0], grid.CellSize, grid.Cols)
		r0, r1 := span(s.MinZ, s.MaxZ, grid.Origin[1], grid.CellSize, grid.Rows)
		for r := r0; r < r1; r++ {
			for c := c0; c < c1; c++ {
				at, ok := index[[2]int{c, r}]
				if !ok {
					index[[2]int{c, r}] = len(cells)
					cells = append(cells, Cell{c, r, s.Floor, s.Top, s.Material, s.Move, s.Sight, s.Shot, []string{s.ID}})
					continue
				}
				cell := &cells[at]
				if s.Top > cell.Top {
					cell.Top, cell.Material = s.Top, s.Material
				}
				cell.Floor = math.Min(cell.Floor, s.Floor)
				cell.Move, cell.Sight, cell.Shot = cell.Move || s.Move, cell.Sight || s.Sight, cell.Shot || s.Shot
				cell.Solids = append(cell.Solids, s.ID)
			}
		}
	}
	slices.SortFunc(cells, func(a, b Cell) int { return (a.Row-b.Row)*grid.Cols + a.Col - b.Col })
	blocked := 0
	for _, c := range cells {
		if c.Move {
			blocked++
		}
	}
	return CompiledLevel{
		Schema: schema, ID: lvl.ID, Title: lvl.Title,
		NavGrid: [2]int{grid.Cols, grid.Rows}, BlockedCnt: blocked,
		RampCnt: len(lvl.Ramps), ZoneCnt: len(lvl.Zones),
		Grid: grid, GroundY: lvl.GroundY, Ramps: ramps, Solids: solids, Cells: cells, Source: lvl,
	}, nil
}

// A misspelled field would quietly turn into a default, so unknown names stop the build.
func parse(raw []byte) (LevelManifest, error) {
	var lvl LevelManifest
	dec := json.NewDecoder(bytes.NewReader(raw))
	dec.DisallowUnknownFields()
	if err := dec.Decode(&lvl); err != nil {
		return lvl, err
	}
	if dec.More() {
		return lvl, errors.New("only one level per file")
	}
	return lvl, nil
}

// demo is Slice 02. core/src/slices.blood loads the same ramp and boxes, and
// pipelines/check-level.test.mjs fails when the two disagree.
func demo() LevelManifest {
	west, east := 2.35, 2.15
	return LevelManifest{
		ID:       "iron-canyon-blitz",
		Title:    "Slice 02 · Iron Canyon Blitz",
		BoundsXZ: [4]float64{-32, -16, 32, 16},
		Ramps: []RampSpec{
			{ID: "north_gunnery_causeway", X0: -9.5, X1: -6.2, X2: -0.8, X3: 2.5, ZMin: 3.3, ZMax: 6.6, YTop: 0.72},
		},
		Obstacles: []ObstacleSpec{
			{ID: "fumarole_west", MinX: -3.55, MinZ: -4.05, MaxX: -1.25, MaxZ: -1.75, Height: &west, Material: "basalt"},
			{ID: "fumarole_east", MinX: 4.25, MinZ: 1.55, MaxX: 6.55, MaxZ: 3.85, Height: &east, Material: "basalt"},
		},
		Zones: []ZoneSpec{},
	}
}

func run() error {
	in := flag.String("in", "", "Input .level.json")
	out := flag.String("out", "", "Compiled level to write, .json or .js")
	slim := flag.Bool("slim", false, "Leave out the cells and the source, for shipping. Only the Studio overlay draws them")
	useDemo := flag.Bool("demo", false, "Compile the Iron Canyon level from Studio")
	flag.Parse()

	lvl := demo()
	if !*useDemo && *in != "" {
		raw, err := os.ReadFile(*in)
		if err != nil {
			return err
		}
		if lvl, err = parse(raw); err != nil {
			return fmt.Errorf("%s: %w", *in, err)
		}
	}
	comp, err := compile(lvl)
	if err != nil {
		return err
	}
	if *out != "" {
		shipped := comp
		encode := func() ([]byte, error) { return json.MarshalIndent(shipped, "", "  ") }
		if *slim {
			shipped.Cells = []Cell{}
			shipped.Source.Obstacles, shipped.Source.Ramps = []ObstacleSpec{}, []RampSpec{}
			encode = func() ([]byte, error) { return json.Marshal(shipped) }
		}
		enc, err := encode()
		if err != nil {
			return err
		}
		// Browsers differ on importing JSON. A module works in all of them.
		if ext := filepath.Ext(*out); ext == ".js" || ext == ".mjs" {
			enc = append([]byte("// Compiled by artery-level-pack. Edit the .level.json, not this.\nexport default "), append(enc, ';')...)
		}
		if err := os.WriteFile(*out, append(enc, '\n'), 0o644); err != nil {
			return err
		}
	}
	core := "fits"
	alongZ := slices.ContainsFunc(comp.Ramps, func(r Ramp) bool { return r.Axis == "z" })
	if comp.Grid.Cols > coreCols || comp.Grid.Rows > coreRows || comp.Grid.CellSize != 1 || comp.GroundY != 0 || alongZ {
		core = "no, use artery-space.js"
	}
	fmt.Printf("OK artery-level-pack · %s · nav=%dx%d origin=%g,%g blocked=%d ramps=%d zones=%d core=%s\n",
		comp.ID, comp.Grid.Cols, comp.Grid.Rows, comp.Grid.Origin[0], comp.Grid.Origin[1], comp.BlockedCnt, comp.RampCnt, comp.ZoneCnt, core)
	return nil
}

func main() {
	if err := run(); err != nil {
		fmt.Fprintf(os.Stderr, "artery-level-pack: %v\n", err)
		os.Exit(1)
	}
}
