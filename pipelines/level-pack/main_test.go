package main

import (
	"math"
	"reflect"
	"strings"
	"testing"
)

func box(id string, x0, z0, x1, z1 float64) ObstacleSpec {
	return ObstacleSpec{ID: id, MinX: x0, MinZ: z0, MaxX: x1, MaxZ: z1}
}

func must(t *testing.T, l LevelManifest) CompiledLevel {
	t.Helper()
	c, err := compile(l)
	if err != nil {
		t.Fatal(err)
	}
	return c
}

func shift(l LevelManifest, x, z float64) LevelManifest {
	l.BoundsXZ = [4]float64{l.BoundsXZ[0] + x, l.BoundsXZ[1] + z, l.BoundsXZ[2] + x, l.BoundsXZ[3] + z}
	obs := make([]ObstacleSpec, len(l.Obstacles))
	for i, o := range l.Obstacles {
		o.MinX, o.MaxX, o.MinZ, o.MaxZ = o.MinX+x, o.MaxX+x, o.MinZ+z, o.MaxZ+z
		obs[i] = o
	}
	ramps := make([]RampSpec, len(l.Ramps))
	for i, r := range l.Ramps {
		r.X0, r.X1, r.X2, r.X3, r.ZMin, r.ZMax = r.X0+x, r.X1+x, r.X2+x, r.X3+x, r.ZMin+z, r.ZMax+z
		ramps[i] = r
	}
	l.Obstacles, l.Ramps = obs, ramps
	return l
}

func TestMovingALevelKeepsItsCells(t *testing.T) {
	crate := LevelManifest{ID: "crate", BoundsXZ: [4]float64{-32, -16, 32, 16}, Obstacles: []ObstacleSpec{
		box("crate", .1, .1, 2.9, 2.9), box("flush", 4, 1, 7, 4), box("edge", -32, -16, -30.5, 16),
	}}
	for _, l := range []LevelManifest{crate, demo()} {
		home := must(t, l)
		for _, d := range [][2]float64{{100, 100}, {-731.3, 12.7}, {.1, -.3}, {4096.123, -4096.77}} {
			got := must(t, shift(l, d[0], d[1]))
			if got.BlockedCnt != home.BlockedCnt || len(got.Cells) != len(home.Cells) {
				t.Fatalf("%s moved %v: %d cells, want %d", l.ID, d, got.BlockedCnt, home.BlockedCnt)
			}
			for i, c := range got.Cells {
				h := home.Cells[i]
				if c.Col != h.Col || c.Row != h.Row || math.Abs(c.Top-h.Top) > 1e-6 || !reflect.DeepEqual(c.Solids, h.Solids) {
					t.Fatalf("%s moved %v: cell %+v, want %+v", l.ID, d, c, h)
				}
			}
		}
	}
	only := crate
	only.Obstacles = crate.Obstacles[:1]
	if n := must(t, only).BlockedCnt; n != 9 {
		t.Fatalf("crate fills %d cells, want 9", n)
	}
	only.Obstacles = crate.Obstacles[1:2]
	if n := must(t, only).BlockedCnt; n != 9 {
		t.Fatalf("a 3 by 3 box on the cell lines fills %d cells, want 9", n)
	}
}

func TestGridFollowsBoundsAndCellSize(t *testing.T) {
	c := must(t, LevelManifest{BoundsXZ: [4]float64{10, 20, 15.2, 23}, CellSize: .5, Obstacles: []ObstacleSpec{box("a", 9, 19, 10.4, 20.4)}})
	if c.Grid != (Grid{[2]float64{10, 20}, .5, 11, 6}) || c.NavGrid != [2]int{11, 6} || c.BlockedCnt != 1 {
		t.Fatalf("%+v", c)
	}
}

func TestSolidsCarryHeightMaterialAndRules(t *testing.T) {
	low, h := .8, 1.2
	c := must(t, LevelManifest{BoundsXZ: [4]float64{0, 0, 10, 10},
		Ramps: []RampSpec{{ID: "r", X0: 5, X1: 6, X2: 10, X3: 10, ZMin: 0, ZMax: 10, YTop: 1}},
		Obstacles: []ObstacleSpec{
			{ID: "table", MinX: 0, MinZ: 0, MaxX: 2, MaxZ: 1, Height: &low, Material: "wood"},
			{ID: "glass", MinX: 1, MinZ: 0, MaxX: 2, MaxZ: 1, Blocks: []string{"move", "shot"}},
			{ID: "raised", MinX: 7, MinZ: 7, MaxX: 8, MaxZ: 8, Height: &h},
		}})
	want := []Cell{
		{0, 0, 0, .8, "wood", true, true, true, []string{"table"}},
		{1, 0, 0, 3, "default", true, true, true, []string{"table", "glass"}},
		{7, 7, 1, 2.2, "default", true, true, true, []string{"raised"}},
	}
	if !reflect.DeepEqual(c.Cells, want) {
		t.Fatalf("%+v", c.Cells)
	}
	if g := c.Solids[1]; g.Sight || !g.Shot || !g.Move {
		t.Fatalf("glass rules %+v", g)
	}
}

func TestBadLevelsAreRefused(t *testing.T) {
	zero := 0.0
	bounds := [4]float64{0, 0, 10, 10}
	for name, l := range map[string]LevelManifest{
		"no bounds":  {},
		"outside":    {BoundsXZ: bounds, Obstacles: []ObstacleSpec{box("a", 20, 0, 21, 1)}},
		"twice":      {BoundsXZ: bounds, Obstacles: []ObstacleSpec{box("a", 0, 0, 1, 1), box("a", 2, 0, 3, 1)}},
		"flat":       {BoundsXZ: bounds, Obstacles: []ObstacleSpec{box("a", 1, 0, 1, 1)}},
		"no height":  {BoundsXZ: bounds, Obstacles: []ObstacleSpec{{ID: "a", MaxX: 1, MaxZ: 1, Height: &zero}}},
		"bad rule":   {BoundsXZ: bounds, Obstacles: []ObstacleSpec{{ID: "a", MaxX: 1, MaxZ: 1, Blocks: []string{"light"}}}},
		"huge":       {BoundsXZ: [4]float64{0, 0, 1e5, 1e5}},
		"ramp order": {BoundsXZ: bounds, Ramps: []RampSpec{{X0: 3, X1: 2, X2: 4, X3: 5, ZMax: 1}}},
		"zone kind":  {BoundsXZ: bounds, Zones: []ZoneSpec{{Kind: "lava", Max: [3]float64{1, 1, 1}}}},
	} {
		if _, err := compile(l); err == nil {
			t.Errorf("accepted a level with %s", name)
		}
	}
	if _, err := parse([]byte(`{"id":"a","boundsXZ":[0,0,1,1],"obstacles":[{"id":"b","heigth":2}]}`)); err == nil || !strings.Contains(err.Error(), "heigth") {
		t.Fatalf("accepted a misspelled field: %v", err)
	}
}

func TestGroundBelowZeroAndRampsAlongZ(t *testing.T) {
	low := 2.0
	lvl := LevelManifest{
		ID: "stairs", BoundsXZ: [4]float64{-4, -12, 4, 8}, GroundY: -3,
		Ramps:     []RampSpec{{ID: "house", Axis: "z", Climb: []float64{-6, 0, 8, 8}, Across: []float64{-4, 4}, YTop: 0}},
		Obstacles: []ObstacleSpec{{ID: "up", MinX: 1, MinZ: 2, MaxX: 2, MaxZ: 3, Height: &low}, {ID: "down", MinX: 1, MinZ: -9, MaxX: 2, MaxZ: -8, Height: &low}},
	}
	got, err := compile(lvl)
	if err != nil {
		t.Fatal(err)
	}
	if got.Solids[0].Floor != 0 || got.Solids[1].Floor != -3 {
		t.Fatalf("props should stand on their own floor, got %v and %v", got.Solids[0].Floor, got.Solids[1].Floor)
	}
	if h := groundAt(got.Ramps, got.GroundY, 0, -3); h != -1.5 {
		t.Fatalf("half way down should be -1.5, got %v", h)
	}
	for name, r := range map[string]RampSpec{
		"no axis":          {Climb: []float64{0, 1, 2, 3}, Across: []float64{0, 1}, YTop: 1},
		"three marks":      {Axis: "z", Climb: []float64{0, 1, 2}, Across: []float64{0, 1}, YTop: 1},
		"both ways":        {Axis: "z", Climb: []float64{0, 1, 2, 3}, Across: []float64{0, 1}, X3: 2, YTop: 1},
		"below the ground": {Axis: "z", Climb: []float64{0, 1, 2, 3}, Across: []float64{0, 1}, YTop: -4},
	} {
		lvl.Ramps = []RampSpec{r}
		if _, err := compile(lvl); err == nil {
			t.Errorf("%s should be refused", name)
		}
	}
}
