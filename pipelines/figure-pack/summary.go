package main

import (
	"encoding/json"
	"fmt"
	"strings"
)

// summary says in a few lines what a model holds.
func summary(raw []byte) (string, error) {
	m, err := readModel(raw)
	if err != nil {
		return "", err
	}
	var meshes []struct {
		Primitives []struct {
			Attributes map[string]int `json:"attributes"`
			Indices    *int           `json:"indices"`
		} `json:"primitives"`
	}
	var skins []struct {
		Joints []int `json:"joints"`
	}
	for key, into := range map[string]any{"meshes": &meshes, "skins": &skins} {
		if part, ok := m.rest[key]; ok {
			if err := json.Unmarshal(part, into); err != nil {
				return "", fmt.Errorf("its %s can't be read: %w", key, err)
			}
		}
	}
	corners := 0
	for _, mesh := range meshes {
		for _, p := range mesh.Primitives {
			i, ok := p.Attributes["POSITION"]
			if p.Indices != nil {
				i, ok = *p.Indices, true
			}
			if ok && i >= 0 && i < len(m.accessors) {
				corners += m.accessors[i].Count
			}
		}
	}
	bones := 0
	if len(skins) > 0 {
		bones = len(skins[0].Joints)
	}
	var b strings.Builder
	fmt.Fprintf(&b, "%d KB, %d triangles, %d bones, %d pictures, %d moves", len(raw)/1024, corners/3, bones, len(m.images), len(m.animations))
	// Notes it can't read are someone else's, and no reason to say nothing about the rest
	if c, err := m.cut(); err == nil && len(c.Pieces) > 0 {
		fmt.Fprintf(&b, ", cut into %d pieces", len(c.Pieces))
	}
	for _, a := range m.animations {
		var long float64
		for _, s := range a.Samplers {
			if s.Input >= 0 && s.Input < len(m.accessors) && len(m.accessors[s.Input].Max) == 1 {
				long = max(long, m.accessors[s.Input].Max[0])
			}
		}
		fmt.Fprintf(&b, "\n  %s, %.2f s", a.Name, long)
		var about struct {
			Hits []float64 `json:"hits"`
			Hit  float64   `json:"hit"`
		}
		if json.Unmarshal(a.Extras, &about) == nil {
			if len(about.Hits) == 0 && about.Hit > 0 {
				about.Hits = []float64{about.Hit}
			}
			for _, h := range about.Hits {
				fmt.Fprintf(&b, ", lands at %.2f", h)
			}
		}
	}
	return b.String(), nil
}
