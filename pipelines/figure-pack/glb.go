package main

import (
	"encoding/binary"
	"encoding/json"
	"errors"
	"fmt"
	"math"
)

// The numbers glTF gives its kinds of value
const (
	kindUint8   = 5121
	kindInt16   = 5122
	kindUint16  = 5123
	kindUint32  = 5125
	kindFloat32 = 5126
)

var (
	kindBytes  = map[int]int{5120: 1, kindUint8: 1, kindInt16: 2, kindUint16: 2, kindUint32: 4, kindFloat32: 4}
	shapeParts = map[string]int{"SCALAR": 1, "VEC2": 2, "VEC3": 3, "VEC4": 4, "MAT2": 4, "MAT3": 9, "MAT4": 16}
)

// Accessor is one list of values in the file: the corners of a mesh, or the keys of a move.
type Accessor struct {
	BufferView    *int            `json:"bufferView,omitempty"`
	ByteOffset    int             `json:"byteOffset,omitempty"`
	ComponentType int             `json:"componentType"`
	Normalized    bool            `json:"normalized,omitempty"`
	Count         int             `json:"count"`
	Type          string          `json:"type"`
	Max           []float64       `json:"max,omitempty"`
	Min           []float64       `json:"min,omitempty"`
	Sparse        json.RawMessage `json:"sparse,omitempty"`
}

type BufferView struct {
	Buffer     int `json:"buffer"`
	ByteOffset int `json:"byteOffset,omitempty"`
	ByteLength int `json:"byteLength"`
	ByteStride int `json:"byteStride,omitempty"`
	Target     int `json:"target,omitempty"`
}

type Buffer struct {
	ByteLength int    `json:"byteLength"`
	URI        string `json:"uri,omitempty"`
}

type Image struct {
	Name       string `json:"name,omitempty"`
	URI        string `json:"uri,omitempty"`
	MimeType   string `json:"mimeType,omitempty"`
	BufferView *int   `json:"bufferView,omitempty"`
}

type Target struct {
	Node *int   `json:"node,omitempty"`
	Path string `json:"path"`
}

type Channel struct {
	Sampler int    `json:"sampler"`
	Target  Target `json:"target"`
}

type Sampler struct {
	Input         int    `json:"input"`
	Output        int    `json:"output"`
	Interpolation string `json:"interpolation,omitempty"`
}

type Animation struct {
	Name     string          `json:"name,omitempty"`
	Channels []Channel       `json:"channels"`
	Samplers []Sampler       `json:"samplers"`
	Extras   json.RawMessage `json:"extras,omitempty"`
}

type Node struct {
	Name        string    `json:"name"`
	Translation []float64 `json:"translation"`
	Rotation    []float64 `json:"rotation"`
	Scale       []float64 `json:"scale"`
}

// Model is a binary glTF file. Parts this tool doesn't change stay in `rest` as they came.
type Model struct {
	rest       map[string]json.RawMessage
	accessors  []Accessor
	views      []BufferView
	images     []Image
	animations []Animation
	nodes      []Node
	bin        []byte
}

func take[T any](rest map[string]json.RawMessage, key string, into *T) error {
	raw, ok := rest[key]
	if !ok {
		return nil
	}
	delete(rest, key)
	if err := json.Unmarshal(raw, into); err != nil {
		return fmt.Errorf("its %s can't be read: %w", key, err)
	}
	return nil
}

func readModel(raw []byte) (*Model, error) {
	if len(raw) < 20 || binary.LittleEndian.Uint32(raw) != 0x46546c67 {
		return nil, errors.New("that is not a GLB model")
	}
	words := int(binary.LittleEndian.Uint32(raw[12:]))
	if words < 0 || 20+words > len(raw) {
		return nil, errors.New("the file is cut short")
	}
	m := &Model{rest: map[string]json.RawMessage{}}
	if err := json.Unmarshal(raw[20:20+words], &m.rest); err != nil {
		return nil, fmt.Errorf("its description can't be read: %w", err)
	}
	if at := 20 + words; at+8 <= len(raw) {
		size := int(binary.LittleEndian.Uint32(raw[at:]))
		if at+8+size > len(raw) {
			return nil, errors.New("the file is cut short")
		}
		m.bin = raw[at+8 : at+8+size]
	}
	var needs []string
	var buffers []Buffer
	if err := errors.Join(take(m.rest, "extensionsRequired", &needs), take(m.rest, "buffers", &buffers),
		take(m.rest, "accessors", &m.accessors), take(m.rest, "bufferViews", &m.views),
		take(m.rest, "images", &m.images), take(m.rest, "animations", &m.animations)); err != nil {
		return nil, err
	}
	if len(needs) > 0 {
		return nil, fmt.Errorf("it needs %s. Export it without that", needs[0])
	}
	if len(buffers) > 1 || (len(buffers) == 1 && buffers[0].URI != "") {
		return nil, errors.New("its data is in other files. Export it as one .glb")
	}
	if raw, ok := m.rest["nodes"]; ok {
		if err := json.Unmarshal(raw, &m.nodes); err != nil {
			return nil, fmt.Errorf("its nodes can't be read: %w", err)
		}
	}
	return m, nil
}

// view gives the bytes of one stretch of the file.
func (m *Model) view(i int) ([]byte, error) {
	if i < 0 || i >= len(m.views) {
		return nil, fmt.Errorf("it points at data %d, which isn't there", i)
	}
	v := m.views[i]
	if v.ByteOffset < 0 || v.ByteLength < 0 || v.ByteOffset > len(m.bin) || v.ByteLength > len(m.bin)-v.ByteOffset {
		return nil, fmt.Errorf("data %d runs past the end of the file", i)
	}
	return m.bin[v.ByteOffset : v.ByteOffset+v.ByteLength], nil
}

// packed gives the values of an accessor side by side, with any gaps between them taken out.
func (m *Model) packed(i int) (Accessor, []byte, error) {
	if i < 0 || i >= len(m.accessors) {
		return Accessor{}, nil, fmt.Errorf("it points at values %d, which aren't there", i)
	}
	a := m.accessors[i]
	size := kindBytes[a.ComponentType] * shapeParts[a.Type]
	if a.BufferView == nil || len(a.Sparse) > 0 || size == 0 || a.Count < 1 {
		return a, nil, errors.New("it stores values in a way this tool can't read. Export it again without sparse data")
	}
	from, err := m.view(*a.BufferView)
	if err != nil {
		return a, nil, err
	}
	stride := m.views[*a.BufferView].ByteStride
	if stride == 0 {
		stride = size
	}
	if a.ByteOffset < 0 || stride < size || a.ByteOffset > len(from)-size || a.Count-1 > (len(from)-size-a.ByteOffset)/stride {
		return a, nil, fmt.Errorf("values %d run past the end of their data", i)
	}
	out := make([]byte, 0, a.Count*size)
	for k := range a.Count {
		at := a.ByteOffset + k*stride
		out = append(out, from[at:at+size]...)
	}
	return a, out, nil
}

// numbers gives an accessor's values as plain numbers, fractions worked out.
func (m *Model) numbers(i int) ([]float64, int, error) {
	a, raw, err := m.packed(i)
	if err != nil {
		return nil, 0, err
	}
	out := make([]float64, a.Count*shapeParts[a.Type])
	for k := range out {
		switch a.ComponentType {
		case kindFloat32:
			out[k] = float64(math.Float32frombits(binary.LittleEndian.Uint32(raw[k*4:])))
		case kindInt16:
			out[k] = float64(int16(binary.LittleEndian.Uint16(raw[k*2:])))
			if a.Normalized {
				out[k] = math.Max(out[k]/32767, -1)
			}
		case kindUint16:
			out[k] = float64(binary.LittleEndian.Uint16(raw[k*2:]))
			if a.Normalized {
				out[k] /= 65535
			}
		case kindUint8:
			out[k] = float64(raw[k])
			if a.Normalized {
				out[k] /= 255
			}
		case kindUint32:
			out[k] = float64(binary.LittleEndian.Uint32(raw[k*4:]))
		default:
			out[k] = float64(int8(raw[k]))
			if a.Normalized {
				out[k] = math.Max(out[k]/127, -1)
			}
		}
	}
	return out, shapeParts[a.Type], nil
}

// What a stretch of the file is for
const (
	forCorners = 34962
	forIndices = 34963
)

// Writer builds the new file. Values that turn out the same are stored once.
type Writer struct {
	accessors []Accessor
	views     []BufferView
	bin       []byte
	moves     []byte // every move's keys share one view, which keeps the description short
	seen      map[string]int
}

func (w *Writer) put(data []byte, target int) int {
	for len(w.bin)%4 != 0 {
		w.bin = append(w.bin, 0)
	}
	w.views = append(w.views, BufferView{ByteOffset: len(w.bin), ByteLength: len(data), Target: target})
	w.bin = append(w.bin, data...)
	return len(w.views) - 1
}

func (w *Writer) values(a Accessor, data []byte, target int) int {
	// What belongs to a corner of the mesh has to start on a multiple of four
	size, stride := kindBytes[a.ComponentType]*shapeParts[a.Type], 0
	if target == forCorners && size%4 != 0 {
		stride = (size + 3) / 4 * 4
		wide := make([]byte, a.Count*stride)
		for k := range a.Count {
			copy(wide[k*stride:], data[k*size:(k+1)*size])
		}
		data = wide
	}
	view := w.put(data, target)
	w.views[view].ByteStride = stride
	a.BufferView, a.ByteOffset = &view, 0
	w.accessors = append(w.accessors, a)
	return len(w.accessors) - 1
}

// keys stores part of a move. The view they go in is filled in by `finish`.
func (w *Writer) keys(a Accessor, data []byte) int {
	name := fmt.Sprintf("%d %s %s", a.ComponentType, a.Type, data)
	if i, ok := w.seen[name]; ok {
		return i
	}
	for len(w.moves)%4 != 0 {
		w.moves = append(w.moves, 0)
	}
	a.ByteOffset = len(w.moves)
	w.moves = append(w.moves, data...)
	w.accessors = append(w.accessors, a)
	if w.seen == nil {
		w.seen = map[string]int{}
	}
	w.seen[name] = len(w.accessors) - 1
	return len(w.accessors) - 1
}

func (w *Writer) finish(rest map[string]any) ([]byte, error) {
	if len(w.moves) > 0 {
		view := w.put(w.moves, 0)
		for i := range w.accessors {
			if w.accessors[i].BufferView == nil {
				w.accessors[i].BufferView = &view
			}
		}
	}
	for len(w.bin)%4 != 0 {
		w.bin = append(w.bin, 0)
	}
	rest["accessors"], rest["bufferViews"] = w.accessors, w.views
	rest["buffers"] = []Buffer{{ByteLength: len(w.bin)}}
	words, err := json.Marshal(rest)
	if err != nil {
		return nil, err
	}
	for len(words)%4 != 0 {
		words = append(words, ' ')
	}
	out := make([]byte, 0, 28+len(words)+len(w.bin))
	le := binary.LittleEndian
	out = le.AppendUint32(out, 0x46546c67)
	out = le.AppendUint32(out, 2)
	out = le.AppendUint32(out, uint32(28+len(words)+len(w.bin)))
	out = le.AppendUint32(out, uint32(len(words)))
	out = le.AppendUint32(out, 0x4e4f534a)
	out = append(out, words...)
	out = le.AppendUint32(out, uint32(len(w.bin)))
	out = le.AppendUint32(out, 0x004e4942)
	return append(out, w.bin...), nil
}
