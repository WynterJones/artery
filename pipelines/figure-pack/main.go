// artery-figure makes characters for Three.js games: one picture in, a rigged and moving model out.
//
//	artery-figure setup
//	artery-figure make -name guard -picture guard.png -who "a castle guard in a steel hat" -moves Idle_Loop,Walk_Loop -out guard.glb
//	artery-figure pack -moves Idle_Loop,Walk_Loop -out guard.glb big.glb
//	artery-figure info guard.glb
//
// Bloodlathe does the making. This fetches a tried version of it, runs it in a folder of its own
// and packs what comes out small enough for the web. sdk/artery-figure.js plays the result.
package main

import (
	"errors"
	"flag"
	"fmt"
	"os"
	"strings"
)

const usage = `artery-figure makes rigged characters for Three.js games

  setup   fetch Bloodlathe and get it ready. About 500 MB, in a folder of its own
  make    turn a picture into a model that moves, then pack it
  slim    pack a character that was made before, without drawing it again
  pack    make any .glb smaller: fewer moves, smaller pictures, tighter keys
  info    say what is in a .glb

Write artery-figure COMMAND -h for its options`

func words(s string) (out []string) {
	for _, w := range strings.FieldsFunc(s, func(r rune) bool { return r == ',' || r == ' ' }) {
		out = append(out, w)
	}
	return out
}

func run(args []string) error {
	if len(args) == 0 {
		return errors.New(usage)
	}
	f := flag.NewFlagSet("artery-figure "+args[0], flag.ContinueOnError)
	dir := f.String("dir", "", "where Bloodlathe lives. The cache folder of this computer unless ARTERY_BLOODLATHE says otherwise")
	var o Order
	var p Options
	var moves, out string
	making := args[0] == "make" || args[0] == "slim"
	if making {
		f.StringVar(&o.Name, "name", "", "a short name, like castle-guard")
		f.Float64Var(&o.Shape.Girth, "girth", 0, "make a person wider or thinner than it was drawn, 0.7 to 1.6. 1 is as drawn")
		f.Float64Var(&o.Shape.Belly, "belly", 0, "make its belly stick out more or less, 0.6 to 2. 1 is as drawn")
		f.IntVar(&o.Triangles, "triangles", 12000, "how many triangles the body may have. 0 leaves it as it was made, about 27000")
	}
	if args[0] == "slim" {
		f.BoolVar(&o.Again, "again", false, "build it again first, after a change to its joints.json")
	}
	if args[0] == "make" {
		f.StringVar(&o.Picture, "picture", "", "the whole character from the front, arms a little out, on a plain background")
		f.StringVar(&o.Who, "who", "", "who it is and what they wear, in one line")
		f.StringVar(&o.Build, "build", "", "have a person drawn fat, stocky, thin or muscular, or say it in your own words")
		f.StringVar(&o.Body, "body", "person", strings.Join(bodies, ", "))
	}
	var pieces bool
	if making {
		f.BoolVar(&pieces, "pieces", false, "also write what it comes apart into, as NAME-pieces.glb beside the model. For artery-burst.js")
	}
	if making || args[0] == "pack" {
		f.StringVar(&moves, "moves", "", "the moves it needs, with commas between. Every move it has when left out")
		f.IntVar(&p.Size, "size", 1024, "the longest side of a picture, in dots")
		f.IntVar(&p.Quality, "quality", 86, "of the pictures, 1 to 100")
		f.StringVar(&out, "out", "", "the .glb to write")
	}
	switch args[0] {
	case "setup", "make", "slim", "pack", "info":
	case "help", "-h", "--help":
		fmt.Println(usage)
		return nil
	default:
		return fmt.Errorf("there is no %s\n\n%s", args[0], usage)
	}
	if err := f.Parse(args[1:]); err != nil {
		if errors.Is(err, flag.ErrHelp) {
			return nil
		}
		return err
	}
	o.Moves, p.Moves = words(moves), words(moves)

	if args[0] == "info" {
		if f.NArg() == 0 {
			return errors.New("which .glb?")
		}
		for _, file := range f.Args() {
			if err := tell(file); err != nil {
				return err
			}
		}
		return nil
	}
	lathe, err := openLathe(*dir)
	if err != nil {
		return err
	}
	if args[0] == "setup" {
		return lathe.setup()
	}

	// Everything that can be wrong with the order is said before ten minutes of work
	if out == "" {
		return errors.New("-out is missing. Name the .glb to write")
	}
	if p.Size < 16 || p.Size > 8192 {
		return errors.New("-size is between 16 and 8192")
	}
	if p.Quality < 1 || p.Quality > 100 {
		return errors.New("-quality is between 1 and 100")
	}
	var from string
	switch args[0] {
	case "make":
		from, err = lathe.make(o)
	case "slim":
		if !plainName.MatchString(o.Name) {
			return errors.New("-name is missing. Which character?")
		}
		if err := o.changes(); err != nil {
			return err
		}
		from, err = lathe.lighter(o)
	default:
		if f.NArg() != 1 {
			return errors.New("name one .glb to pack, after the options")
		}
		from = f.Arg(0)
	}
	if err != nil {
		return err
	}
	raw, err := os.ReadFile(from)
	if err != nil {
		return err
	}
	small, err := pack(raw, p)
	if err != nil {
		return fmt.Errorf("%s: %w", from, err)
	}
	if err := os.WriteFile(out, small, 0o644); err != nil {
		return err
	}
	fmt.Printf("OK artery-figure · %s · %d KB, was %d KB\n", out, len(small)/1024, len(raw)/1024)
	if pieces {
		cut, err := lathe.pieces(o.Name, from)
		if err != nil {
			return err
		}
		if cut, err = packPieces(cut, small, p); err != nil {
			return fmt.Errorf("the pieces: %w", err)
		}
		if err := os.WriteFile(piecesFile(out), cut, 0o644); err != nil {
			return err
		}
		fmt.Printf("OK artery-figure · %s · %d KB\n", piecesFile(out), len(cut)/1024)
	} else if making && !missing(piecesFile(out)) {
		fmt.Printf("%s is from before, and may not fit this model. Add -pieces to cut it again\n", piecesFile(out))
	}
	if making {
		fmt.Printf("Its working files are in %s\n", lathe.creature(o.Name))
		if s := lathe.slimmer(o); s != "" && args[0] == "make" {
			fmt.Println(s)
		}
	}
	return tell(out)
}

// tell prints what is in a model, for a person choosing moves or watching its size.
func tell(file string) error {
	raw, err := os.ReadFile(file)
	if err != nil {
		return err
	}
	s, err := summary(raw)
	if err != nil {
		return fmt.Errorf("%s: %w", file, err)
	}
	fmt.Printf("%s: %s\n", file, s)
	return nil
}

func main() {
	if err := run(os.Args[1:]); err != nil {
		fmt.Fprintf(os.Stderr, "artery-figure: %v\n", err)
		os.Exit(1)
	}
}
