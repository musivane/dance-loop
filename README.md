# DanceLoop

A private, static, single-page practice companion for dancers. Load your music, find the pulse, follow an eight-count, and repeat a phrase at your own pace. Salsa-friendly; useful for any music with a steady beat. The planned home is **musivane.us.ci**.

## Run

Open `index.html` directly in a current browser. There is no build, installation, account, or API key. A classic script makes it work from `file://` as well as a static server.

For local HTTP serving, run this command in the project directory:

```sh
python3 -m http.server 8080 --bind 127.0.0.1
```

Open the local server on port 8080. Any static file server can serve the six project files. No server-side audio processing or application runtime is required. The project is intended for a 0.5 vCPU / 512 MB VPS serving only static files; actual capacity depends on the static server, operating system, and traffic.

## Practice

- Choose an audio file or drop one into the drop zone. WAV, MP3, and other formats work when supported by the browser's decoder.
- **Try the demo** synthesizes an original 32-second salsa-inspired rhythm at **120 BPM**, with a clave-like pattern, bass, and shaker. It uses the same detector, waveform, and playback as an imported track; its tempo is not hard-coded into the detection result.
- Check the detected BPM and heuristic confidence. Use half/double tempo, ±1 BPM, the numeric BPM input (30–300), or tap at least three times to set a pulse.
- Move the first-beat offset using milliseconds or ±10 ms. The grid's count 1 should match the musical downbeat you choose. Offset can span the track, letting you correct the phrase as well as the pulse.
- Play/pause and click the waveform to seek. Focus the waveform and use arrow keys (±5 seconds), Home, or End. Space plays/pauses when focus is outside other interactive controls.
- Choose 8, 16, or 32 counts, choose the starting count, then **Set near playhead** to select the nearest matching count that fits a full loop. Start-count changes also align near the playhead. Enable **Loop** to repeat. While looping, seeking is constrained to the loop; turn Loop off to seek elsewhere. Loops that cannot fit are disabled with an explanation.
- An eight-click count-in runs before Play or an active Restart when enabled. Pausing cancels scheduled clicks. Grid, speed, seek, and loop edits resume immediately without another lead-in. Loop restarts remain continuous and do not insert another count-in.
- Toggle a beat-grid metronome with an accent on count 1. Volume affects both music and clicks. Rate 0.5×–1.25× changes **tempo and pitch**, like changing record speed; this is not pitch-preserving time stretch. The interface also shows the effective BPM at the chosen speed.

Eight counts are **two bars of 4/4**, not one musical bar. The loop selectors describe counts and phrases to avoid this ambiguity.

## Privacy and public safety

Audio is read into memory using the file picker or drag-and-drop, decoded locally with `decodeAudioData`, and never uploaded. No audio files, audio assets, track sharing, accounts, persistent storage, cookies, external libraries, fonts, analytics, trackers, CDN dependencies, fetches, or network APIs are used. Reloading clears the track. The demo is original synthesized sound; no copyrighted audio is distributed. Only use audio you are permitted to use.

The page's Content Security Policy disallows network connections and external embedding. When served over HTTP, the browser requests the local page, stylesheet, and script. When opened from disk, those files load from disk. There are no third-party resource requests. The footer contains clearly labeled pending attribution, with a non-navigating `href="#"` placeholder and a TODO for the eventual provider-supplied link.

## Beat detection and playback notes

`app.js` downmixes channels and computes RMS energy in 10 ms windows. Positive changes against a short energy history create an onset envelope; noise is gated and large peaks compressed. Normalized autocorrelation over 60–200 BPM selects the best repeating pulse, with a small central-tempo tie preference and parabolic lag refinement. Folding attacks onto the detected period estimates the first-beat phase. Confidence labels describe correlation strength, not statistical certainty. No backend or pretrained model is involved.

Analysis uses at most the first 120 seconds and yields periodically to keep the interface responsive. A sampled, full-track peak envelope drives the high-DPI canvas waveform. AudioBufferSourceNode's native loop points provide sample-timed loops; the display derives position from the audio clock, with rate and loop wrap included. Oscillator clicks are scheduled against that clock with a short lookahead. Full-track audio is decoded into RAM. Files over 100 MiB are refused; large files and tracks over five minutes show memory warnings. Decoded audio can be much larger than the original compressed file.

## Limitations

Autocorrelation estimates a steady pulse, not musical understanding. Syncopation can cause half/double estimates; sparse, rubato, silent, very short, or opposite-phase stereo audio may not produce a useful estimate. A low-confidence result defaults to a manually editable grid. A single BPM/offset will drift on live or changing-tempo recordings; there is no tempo map or automatic musical downbeat detection. The offset is a pulse-phase estimate, so you may need to move count 1 by one or more beats.

Native buffer loops are accurately scheduled but a cut across non-zero waveform samples may click; no crossfade is applied. Speed changes shift pitch. Browser background suspension or timer throttling may interrupt sound or metronome clicks; keep the practice tab active. Device/browser codec support and available memory limit imports. This is a practice aid, not a professional beat-tracking system.

## Files and license

- `index.html` — accessible single-page interface and privacy copy.
- `styles.css` — responsive dark studio interface, local system fonts, warm accent.
- `app.js` — synthesis, import, DSP, waveform, transport, loop and practice controls.
- `SIMAFRI-APPLICATION.md` — honest, editable application draft; no hosting approval implied.
- `LICENSE` — MIT license for the code and original synthesized demo.

There is no dependency manifest or build step. See `LICENSE` for the MIT terms.
