// artery-standalone — Artery Engine Standalone Desktop & Portable Offline Game Packager (Go CLI)
// Packages ANY Artery Bloodlang+WebGL2 game or static web game (`--site <dir>`) into:
//   1. Native macOS Universal `.app` + `<Name>-macOS.zip` (using Artery's precompiled Universal Swift/WKWebView
//      game shell, Retina `.icns` icon generation, `Cmd+W` tab-close immunity, persistent disk saves, and
//      Developer ID Hardened Runtime code-signing on macOS).
//   2. Cross-Platform Offline Portable Desktop Bundle (`<Name>-Portable.zip`) with zero-dependency chromeless
//      game-window launchers for Windows (`Play-Windows.bat`), Linux (`Play-Linux.sh`), and macOS (`Play-Mac.command`)
//      plus `manifest.webmanifest`.
//   3. Optional 1-flag Bunny CDN publishing (`--upload-cdn` -> `https://dl.wynter.ai/artery/<slug>/...`).
package main

import (
	"archive/zip"
	"encoding/json"
	"flag"
	"fmt"
	"hash/fnv"
	"io"
	"io/fs"
	"os"
	"os/exec"
	"path/filepath"
	"strings"
)

type AppConfig struct {
	Title   string `json:"title"`
	Slug    string `json:"slug"`
	Version string `json:"version"`
	Width   int    `json:"width"`
	Height  int    `json:"height"`
	Port    int    `json:"port"`
}

func deterministicPort(slug string) int {
	h := fnv.New32a()
	_, _ = h.Write([]byte(slug))
	return 38000 + int(h.Sum32()%20000)
}

func sanitizeArchiveName(title string) string {
	var b strings.Builder
	for _, r := range title {
		if (r >= 'a' && r <= 'z') || (r >= 'A' && r <= 'Z') || (r >= '0' && r <= '9') {
			b.WriteRune(r)
		} else if r == ' ' || r == '-' || r == '_' {
			b.WriteRune('-')
		}
	}
	res := strings.Trim(b.String(), "-")
	for strings.Contains(res, "--") {
		res = strings.ReplaceAll(res, "--", "-")
	}
	if res == "" {
		return "Artery-Game"
	}
	return res
}

func copyDirFiltered(src, dst string) (int, int64, error) {
	fileCount := 0
	var totalBytes int64
	err := filepath.WalkDir(src, func(path string, d fs.DirEntry, err error) error {
		if err != nil {
			return err
		}
		rel, err := filepath.Rel(src, path)
		if err != nil {
			return err
		}
		if rel == "." {
			return os.MkdirAll(dst, 0o755)
		}
		base := filepath.Base(path)
		if base == ".DS_Store" || strings.HasSuffix(base, ".map") || base == "raw_glb" || base == "qa_previews" {
			if d.IsDir() {
				return filepath.SkipDir
			}
			return nil
		}
		target := filepath.Join(dst, rel)
		if d.IsDir() {
			return os.MkdirAll(target, 0o755)
		}
		in, err := os.Open(path)
		if err != nil {
			return err
		}
		defer in.Close()
		if err := os.MkdirAll(filepath.Dir(target), 0o755); err != nil {
			return err
		}
		out, err := os.OpenFile(target, os.O_CREATE|os.O_WRONLY|os.O_TRUNC, 0o644)
		if err != nil {
			return err
		}
		n, cErr := io.Copy(out, in)
		_ = out.Close()
		if cErr != nil {
			return cErr
		}
		fileCount++
		totalBytes += n
		return nil
	})
	return fileCount, totalBytes, err
}

func buildMacIcns(iconPng, outIcns string) error {
	if iconPng == "" {
		return nil
	}
	if _, err := os.Stat(iconPng); err != nil {
		return nil
	}
	tmpDir, err := os.MkdirTemp("", "artery-iconset-*")
	if err != nil {
		return err
	}
	defer os.RemoveAll(tmpDir)

	iconset := filepath.Join(tmpDir, "AppIcon.iconset")
	if err := os.MkdirAll(iconset, 0o755); err != nil {
		return err
	}

	sizes := []struct {
		px   int
		name string
	}{
		{16, "icon_16x16.png"},
		{32, "icon_16x16@2x.png"},
		{32, "icon_32x32.png"},
		{64, "icon_32x32@2x.png"},
		{128, "icon_128x128.png"},
		{256, "icon_128x128@2x.png"},
		{256, "icon_256x256.png"},
		{512, "icon_256x256@2x.png"},
		{512, "icon_512x512.png"},
		{1024, "icon_512x512@2x.png"},
	}

	for _, s := range sizes {
		dst := filepath.Join(iconset, s.name)
		cmd := exec.Command("sips", "-s", "format", "png", "-z", fmt.Sprint(s.px), fmt.Sprint(s.px), iconPng, "--out", dst)
		if out, err := cmd.CombinedOutput(); err != nil {
			return fmt.Errorf("sips %s: %v (%s)", s.name, err, string(out))
		}
	}

	cmd := exec.Command("iconutil", "-c", "icns", iconset, "-o", outIcns)
	if out, err := cmd.CombinedOutput(); err != nil {
		return fmt.Errorf("iconutil: %v (%s)", err, string(out))
	}
	return nil
}

func zipDirectory(srcDir, rootFolderInZip, outZip string) error {
	if err := os.MkdirAll(filepath.Dir(outZip), 0o755); err != nil {
		return err
	}
	zf, err := os.Create(outZip)
	if err != nil {
		return err
	}
	defer zf.Close()
	zw := zip.NewWriter(zf)
	defer zw.Close()

	return filepath.WalkDir(srcDir, func(path string, d fs.DirEntry, err error) error {
		if err != nil || d.IsDir() {
			return err
		}
		rel, err := filepath.Rel(srcDir, path)
		if err != nil {
			return err
		}
		info, err := d.Info()
		if err != nil {
			return err
		}
		hdr, err := zip.FileInfoHeader(info)
		if err != nil {
			return err
		}
		hdr.Name = filepath.ToSlash(filepath.Join(rootFolderInZip, rel))
		hdr.Method = zip.Deflate
		w, err := zw.CreateHeader(hdr)
		if err != nil {
			return err
		}
		f, err := os.Open(path)
		if err != nil {
			return err
		}
		defer f.Close()
		_, err = io.Copy(w, f)
		return err
	})
}

func main() {
	if len(os.Args) < 2 || os.Args[1] != "pack" {
		fmt.Fprintln(os.Stderr, "Usage: artery-standalone pack --site <dir> --name <Title> --slug <slug> [--icon <icon.png>] [--out <dist/standalone>] [--sign <identity|auto>] [--upload-cdn]")
		os.Exit(2)
	}

	fsFlags := flag.NewFlagSet("pack", flag.ExitOnError)
	siteDir := fsFlags.String("site", "", "Built static game directory containing index.html")
	title := fsFlags.String("name", "Artery Game", "Display game title")
	slug := fsFlags.String("slug", "artery-game", "Lowercase slug")
	bundleID := fsFlags.String("bundle-id", "", "macOS CFBundleIdentifier (defaults to ai.wynter.artery.<slug>)")
	version := fsFlags.String("version", "1.0.0", "App semantic version")
	iconPath := fsFlags.String("icon", "", "Optional 512x512+ PNG icon for macOS .icns generation")
	width := fsFlags.Int("width", 1440, "Default standalone window width")
	height := fsFlags.Int("height", 900, "Default standalone window height")
	runnerBin := fsFlags.String("runner", "", "Path to precompiled artery-mac-runner-universal binary")
	outDir := fsFlags.String("out", "dist/standalone", "Output folder for .app and .zip releases")
	signIdentity := fsFlags.String("sign", "auto", "macOS codesign identity ('auto', '-', or explicit Developer ID)")
	uploadCdn := fsFlags.Bool("upload-cdn", false, "Upload macOS & Portable .zip bundles to dl.wynter.ai/artery/<slug>/ via wynter-cdn")
	_ = fsFlags.Parse(os.Args[2:])

	if *siteDir == "" {
		fmt.Fprintln(os.Stderr, "error: --site <dir> is required")
		os.Exit(2)
	}
	absSite, err := filepath.Abs(*siteDir)
	if err != nil {
		fmt.Fprintf(os.Stderr, "error resolving --site: %v\n", err)
		os.Exit(1)
	}
	if _, err := os.Stat(filepath.Join(absSite, "index.html")); err != nil {
		fmt.Fprintf(os.Stderr, "error: %s/index.html not found\n", absSite)
		os.Exit(1)
	}

	exePath, _ := os.Executable()
	defaultRunner := filepath.Join(filepath.Dir(exePath), "artery-mac-runner-universal")
	if *runnerBin == "" {
		*runnerBin = defaultRunner
	}
	if _, err := os.Stat(*runnerBin); err != nil {
		fmt.Fprintf(os.Stderr, "error: precompiled macOS runner not found at %s\n", *runnerBin)
		os.Exit(1)
	}

	if *bundleID == "" {
		cleanSlug := strings.ReplaceAll(*slug, "_", "-")
		*bundleID = "ai.wynter.artery." + cleanSlug
	}

	absOut, err := filepath.Abs(*outDir)
	if err != nil {
		fmt.Fprintf(os.Stderr, "error resolving --out: %v\n", err)
		os.Exit(1)
	}
	if err := os.MkdirAll(absOut, 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "error creating --out: %v\n", err)
		os.Exit(1)
	}

	safeBase := sanitizeArchiveName(*title)
	appBundleName := safeBase + ".app"
	appPath := filepath.Join(absOut, appBundleName)
	_ = os.RemoveAll(appPath)

	macOSDir := filepath.Join(appPath, "Contents", "MacOS")
	resDir := filepath.Join(appPath, "Contents", "Resources")
	embeddedSiteDir := filepath.Join(resDir, "site")
	if err := os.MkdirAll(macOSDir, 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "mkdir MacOS: %v\n", err)
		os.Exit(1)
	}
	if err := os.MkdirAll(embeddedSiteDir, 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "mkdir Resources/site: %v\n", err)
		os.Exit(1)
	}

	// 1. Copy universal Swift/WKWebView runner binary
	runnerBytes, err := os.ReadFile(*runnerBin)
	if err != nil {
		fmt.Fprintf(os.Stderr, "read runner: %v\n", err)
		os.Exit(1)
	}
	execName := *slug
	if err := os.WriteFile(filepath.Join(macOSDir, execName), runnerBytes, 0o755); err != nil {
		fmt.Fprintf(os.Stderr, "write executable: %v\n", err)
		os.Exit(1)
	}

	// 2. Copy static site assets & write artery-app.json
	filesCopied, bytesCopied, err := copyDirFiltered(absSite, embeddedSiteDir)
	if err != nil {
		fmt.Fprintf(os.Stderr, "copy site: %v\n", err)
		os.Exit(1)
	}

	port := deterministicPort(*slug)
	cfg := AppConfig{
		Title:   *title,
		Slug:    *slug,
		Version: *version,
		Width:   *width,
		Height:  *height,
		Port:    port,
	}
	cfgJSON, _ := json.MarshalIndent(cfg, "", "  ")
	_ = os.WriteFile(filepath.Join(resDir, "artery-app.json"), append(cfgJSON, '\n'), 0o644)

	// 3. Build Retina AppIcon.icns if --icon provided
	hasIcon := false
	if *iconPath != "" {
		icnsOut := filepath.Join(resDir, "AppIcon.icns")
		if err := buildMacIcns(*iconPath, icnsOut); err == nil {
			if _, stErr := os.Stat(icnsOut); stErr == nil {
				hasIcon = true
			}
		} else {
			fmt.Fprintf(os.Stderr, "[warn] icon generation skipped: %v\n", err)
		}
	}

	iconPlistEntry := ""
	if hasIcon {
		iconPlistEntry = "\n  <key>CFBundleIconFile</key>\n  <string>AppIcon</string>"
	}

	infoPlist := fmt.Sprintf(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>CFBundleDevelopmentRegion</key>
  <string>en</string>
  <key>CFBundleDisplayName</key>
  <string>%s</string>
  <key>CFBundleExecutable</key>
  <string>%s</string>%s
  <key>CFBundleIdentifier</key>
  <string>%s</string>
  <key>CFBundleInfoDictionaryVersion</key>
  <string>6.0</string>
  <key>CFBundleName</key>
  <string>%s</string>
  <key>CFBundlePackageType</key>
  <string>APPL</string>
  <key>CFBundleShortVersionString</key>
  <string>%s</string>
  <key>CFBundleVersion</key>
  <string>%s</string>
  <key>LSMinimumSystemVersion</key>
  <string>13.0</string>
  <key>NSHighResolutionCapable</key>
  <true/>
  <key>NSAppTransportSecurity</key>
  <dict>
    <key>NSAllowsLocalNetworking</key>
    <true/>
  </dict>
</dict>
</plist>
`, *title, execName, iconPlistEntry, *bundleID, *title, *version, *version)

	if err := os.WriteFile(filepath.Join(appPath, "Contents", "Info.plist"), []byte(infoPlist), 0o644); err != nil {
		fmt.Fprintf(os.Stderr, "write Info.plist: %v\n", err)
		os.Exit(1)
	}

	// 4. Sign macOS .app bundle (auto-detects Developer ID Application certificate when available!)
	resolvedSign := *signIdentity
	if resolvedSign == "auto" {
		out, _ := exec.Command("security", "find-identity", "-v", "-p", "codesigning").Output()
		resolvedSign = "-"
		for _, line := range strings.Split(string(out), "\n") {
			if strings.Contains(line, "Developer ID Application:") {
				if q1 := strings.Index(line, "\""); q1 >= 0 {
					rest := line[q1+1:]
					if q2 := strings.Index(rest, "\""); q2 >= 0 {
						resolvedSign = rest[:q2]
						break
					}
				}
			}
		}
	}

	var signArgs []string
	if resolvedSign == "-" {
		signArgs = []string{"--force", "--deep", "--sign", "-", appPath}
	} else {
		signArgs = []string{"--force", "--deep", "--options", "runtime", "--timestamp", "--sign", resolvedSign, appPath}
	}
	if sOut, err := exec.Command("codesign", signArgs...).CombinedOutput(); err != nil {
		fmt.Fprintf(os.Stderr, "[warn] Developer ID timestamp sign failed (%v: %s), falling back to ad-hoc sign\n", err, strings.TrimSpace(string(sOut)))
		if aOut, aErr := exec.Command("codesign", "--force", "--deep", "--sign", "-", appPath).CombinedOutput(); aErr != nil {
			fmt.Fprintf(os.Stderr, "codesign failed: %v (%s)\n", aErr, string(aOut))
			os.Exit(1)
		}
		resolvedSign = "- (ad-hoc)"
	}
	if vOut, err := exec.Command("codesign", "--verify", "--deep", "--strict", appPath).CombinedOutput(); err != nil {
		fmt.Fprintf(os.Stderr, "codesign verify failed: %v (%s)\n", err, string(vOut))
		os.Exit(1)
	}

	// 5. Archive signed macOS .app with Apple `ditto` (preserves code signature, permissions & resources)
	macZipPath := filepath.Join(absOut, safeBase+"-macOS.zip")
	_ = os.Remove(macZipPath)
	if dOut, err := exec.Command("ditto", "-c", "-k", "--sequesterRsrc", "--keepParent", appPath, macZipPath).CombinedOutput(); err != nil {
		fmt.Fprintf(os.Stderr, "ditto zip failed: %v (%s)\n", err, string(dOut))
		os.Exit(1)
	}

	// 6. Build Cross-Platform Portable Offline Bundle (<Name>-Portable.zip for Windows / Linux / macOS)
	portTmp, err := os.MkdirTemp("", "artery-portable-*")
	if err != nil {
		fmt.Fprintf(os.Stderr, "mktemp portable: %v\n", err)
		os.Exit(1)
	}
	defer os.RemoveAll(portTmp)

	portGameDir := filepath.Join(portTmp, "site")
	_, _, _ = copyDirFiltered(absSite, portGameDir)

	manifest := fmt.Sprintf(`{
  "name": %q,
  "short_name": %q,
  "start_url": "./index.html",
  "display": "standalone",
  "orientation": "landscape",
  "background_color": "#05070d",
  "theme_color": "#05070d"
}
`, *title, *title)
	_ = os.WriteFile(filepath.Join(portGameDir, "manifest.webmanifest"), []byte(manifest), 0o644)

	winBat := fmt.Sprintf(`@echo off
title %s — Artery Standalone Launcher
set PORT=%d
start "" cmd /c "timeout /t 1 /nobreak >nul & (where msedge >nul 2>nul && start msedge --app=http://127.0.0.1:%%PORT%%/index.html --window-size=%d,%d || start chrome --app=http://127.0.0.1:%%PORT%%/index.html --window-size=%d,%d || start http://127.0.0.1:%%PORT%%/index.html)"
where python >nul 2>nul && (python -m http.server %%PORT%% --bind 127.0.0.1 --directory "%%~dp0site" & goto :eof)
where py >nul 2>nul && (py -3 -m http.server %%PORT%% --bind 127.0.0.1 --directory "%%~dp0site" & goto :eof)
where npx >nul 2>nul && (npx --yes serve -l tcp://127.0.0.1:%%PORT%% "%%~dp0site" & goto :eof)
echo Install Python 3 or Node.js to host local WebAssembly assets, or use the native macOS .app build.
pause
`, *title, port, *width, *height, *width, *height)
	_ = os.WriteFile(filepath.Join(portTmp, "Play-Windows.bat"), []byte(strings.ReplaceAll(winBat, "\n", "\r\n")), 0o644)

	linuxSh := fmt.Sprintf(`#!/usr/bin/env bash
set -euo pipefail
DIR="$(cd "$(dirname "$0")" && pwd)"
PORT=%d
python3 -m http.server "$PORT" --bind 127.0.0.1 --directory "$DIR/site" >/dev/null 2>&1 &
SRV_PID=$!
trap 'kill $SRV_PID 2>/dev/null || true' EXIT
sleep 0.4
URL="http://127.0.0.1:${PORT}/index.html"
for BR in google-chrome chromium chromium-browser brave-browser microsoft-edge; do
  if command -v "$BR" >/dev/null 2>&1; then
    "$BR" --app="$URL" --window-size=%d,%d >/dev/null 2>&1 || true
    exit 0
  fi
done
xdg-open "$URL" >/dev/null 2>&1 || open "$URL"
wait $SRV_PID
`, port, *width, *height)
	_ = os.WriteFile(filepath.Join(portTmp, "Play-Linux.sh"), []byte(linuxSh), 0o755)
	_ = os.WriteFile(filepath.Join(portTmp, "Play-Mac.command"), []byte(linuxSh), 0o755)

	readme := fmt.Sprintf("# %s — Standalone Offline Edition (Powered by Artery Engine)\n\n- **macOS Native App**: Unzip `%s-macOS.zip` and double-click `%s.app` (Universal Apple Silicon + Intel, signed, 100%% offline, zero browser tabs).\n- **Windows**: Double-click `Play-Windows.bat` (launches chromeless standalone desktop game window).\n- **Linux**: Run `./Play-Linux.sh`.\n", *title, safeBase, safeBase)
	_ = os.WriteFile(filepath.Join(portTmp, "README.md"), []byte(readme), 0o644)

	portableZipPath := filepath.Join(absOut, safeBase+"-Portable.zip")
	_ = os.Remove(portableZipPath)
	if err := zipDirectory(portTmp, safeBase+"-Portable", portableZipPath); err != nil {
		fmt.Fprintf(os.Stderr, "portable zip failed: %v\n", err)
		os.Exit(1)
	}

	macStat, _ := os.Stat(macZipPath)
	portStat, _ := os.Stat(portableZipPath)
	fmt.Printf(
		"OK artery-standalone pack · %s (%d files, %.2f MB site)\n  macOS .app : %s (signed: %s)\n  macOS .zip : %s (%.2f MB)\n  Portable   : %s (%.2f MB)\n",
		*title, filesCopied, float64(bytesCopied)/(1024*1024),
		appPath, resolvedSign,
		macZipPath, float64(macStat.Size())/(1024*1024),
		portableZipPath, float64(portStat.Size())/(1024*1024),
	)

	if *uploadCdn {
		for _, pair := range [][2]string{
			{macZipPath, fmt.Sprintf("artery/%s/%s-macOS.zip", *slug, safeBase)},
			{portableZipPath, fmt.Sprintf("artery/%s/%s-Portable.zip", *slug, safeBase)},
		} {
			cmd := exec.Command("wynter-cdn", "upload", pair[0], pair[1])
			cmd.Stdout = os.Stdout
			cmd.Stderr = os.Stderr
			if err := cmd.Run(); err != nil {
				fmt.Fprintf(os.Stderr, "wynter-cdn upload %s failed: %v\n", pair[1], err)
				os.Exit(1)
			}
		}
	}
}
