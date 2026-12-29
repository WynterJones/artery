// artery-level-pack — Declarative 3D Level Blockout, HeightRamp, NavMesh & TriggerZone Compiler
// Validates and compiles `.level.json` descriptors (ramps, obstacles, cover/trigger volumes, spawn points)
// into compact deterministic level manifests ready for `artery_core` (`nav_level.blood`) & WebGL2 extrusion.
package main

import (
	"encoding/json"
	"flag"
	"fmt"
	"os"
)

type RampSpec struct {
	ID   string  `json:"id"`
	X0   float64 `json:"x0"`
	X1   float64 `json:"x1"`
	X2   float64 `json:"x2"`
	X3   float64 `json:"x3"`
	ZMin float64 `json:"zMin"`
	ZMax float64 `json:"zMax"`
	YTop float64 `json:"yTop"`
}

type ObstacleSpec struct {
	ID   string  `json:"id"`
	MinX float64 `json:"minX"`
	MinZ float64 `json:"minZ"`
	MaxX float64 `json:"maxX"`
	MaxZ float64 `json:"maxZ"`
}

type ZoneSpec struct {
	ID       string  `json:"id"`
	Kind     string  `json:"kind"` // cover | checkpoint | hazard | dialogue
	Tag      int     `json:"tag"`
	Min      [3]float64 `json:"min"`
	Max      [3]float64 `json:"max"`
	ValuePct int     `json:"valuePct"`
}

type LevelManifest struct {
	ID        string         `json:"id"`
	Title     string         `json:"title"`
	BoundsXZ  [4]float64     `json:"boundsXZ"`
	Ramps     []RampSpec     `json:"ramps"`
	Obstacles []ObstacleSpec `json:"obstacles"`
	Zones     []ZoneSpec     `json:"zones"`
}

type CompiledLevel struct {
	Schema     string `json:"schema"`
	ID         string `json:"id"`
	Title      string `json:"title"`
	NavGrid    [2]int `json:"navGrid"`
	BlockedCnt int    `json:"blockedCells"`
	RampCnt    int    `json:"rampCount"`
	ZoneCnt    int    `json:"zoneCount"`
	Source     LevelManifest `json:"manifest"`
}

func main() {
	inFlag := flag.String("in", "", "Input .level.json manifest (or --demo to emit sample level)")
	outFlag := flag.String("out", "", "Optional output compiled .alevel.json path")
	demoFlag := flag.Bool("demo", false, "Validate built-in Slice 02 Iron Canyon level descriptor")
	flag.Parse()

	var lvl LevelManifest
	if *demoFlag || *inFlag == "" {
		lvl = LevelManifest{
			ID:       "iron-canyon-blitz",
			Title:    "Slice 02 · Iron Canyon Blitz",
			BoundsXZ: [4]float64{-32, -16, 32, 16},
			Ramps: []RampSpec{
				{ID: "north_gunnery_causeway", X0: -9.5, X1: -6.2, X2: -0.8, X3: 2.5, ZMin: 3.3, ZMax: 6.6, YTop: 0.72},
			},
			Obstacles: []ObstacleSpec{
				{ID: "fumarole_west", MinX: -3.75, MinZ: -4.25, MaxX: -1.05, MaxZ: -1.55},
				{ID: "fumarole_east", MinX: 4.05, MinZ: 1.35, MaxX: 6.75, MaxZ: 4.05},
			},
			Zones: []ZoneSpec{
				{ID: "west_vanguard_cover", Kind: "cover", Tag: 101, Min: [3]float64{-15.0, -0.2, -5.5}, Max: [3]float64{-10.5, 2.5, 5.5}, ValuePct: 30},
			},
		}
	} else {
		raw, err := os.ReadFile(*inFlag)
		if err != nil {
			fmt.Fprintf(os.Stderr, "artery-level-pack read error: %v\n", err)
			os.Exit(1)
		}
		if err := json.Unmarshal(raw, &lvl); err != nil {
			fmt.Fprintf(os.Stderr, "artery-level-pack parse error: %v\n", err)
			os.Exit(1)
		}
	}

	// Validate ramps & stamp 64x32 navmesh cells
	for _, r := range lvl.Ramps {
		if !(r.X0 <= r.X1 && r.X1 <= r.X2 && r.X2 <= r.X3) || r.ZMin >= r.ZMax {
			fmt.Fprintf(os.Stderr, "artery-level-pack invalid ramp bounds on %q\n", r.ID)
			os.Exit(1)
		}
	}

	var grid [32][64]bool
	blocked := 0
	for _, ob := range lvl.Obstacles {
		if ob.MinX >= ob.MaxX || ob.MinZ >= ob.MaxZ {
			fmt.Fprintf(os.Stderr, "artery-level-pack invalid obstacle AABB on %q\n", ob.ID)
			os.Exit(1)
		}
		c0 := clampInt(int(ob.MinX+32.0), 0, 63)
		c1 := clampInt(int(ob.MaxX+32.0), 0, 63)
		r0 := clampInt(int(ob.MinZ+16.0), 0, 31)
		r1 := clampInt(int(ob.MaxZ+16.0), 0, 31)
		for r := r0; r <= r1; r++ {
			for c := c0; c <= c1; c++ {
				if !grid[r][c] {
					grid[r][c] = true
					blocked++
				}
			}
		}
	}

	comp := CompiledLevel{
		Schema:     "artery.level.v1",
		ID:         lvl.ID,
		Title:      lvl.Title,
		NavGrid:    [2]int{64, 32},
		BlockedCnt: blocked,
		RampCnt:    len(lvl.Ramps),
		ZoneCnt:    len(lvl.Zones),
		Source:     lvl,
	}

	if *outFlag != "" {
		enc, _ := json.MarshalIndent(comp, "", "  ")
		if err := os.WriteFile(*outFlag, append(enc, '\n'), 0o644); err != nil {
			fmt.Fprintf(os.Stderr, "artery-level-pack write error: %v\n", err)
			os.Exit(1)
		}
	}
	fmt.Printf("OK artery-level-pack · %s · nav=64x32 blocked=%d ramps=%d zones=%d\n",
		comp.ID, comp.BlockedCnt, comp.RampCnt, comp.ZoneCnt)
}

func clampInt(x, lo, hi int) int {
	if x < lo {
		return lo
	}
	if x > hi {
		return hi
	}
	return x
}
