# DanceLoop — free VPS application draft

**Status:** Project presentation draft. This document does not claim that hosting has been granted or activated.

**Project:** DanceLoop  
**Domain:** musivane.us.ci
**Live demo:** https://musivane.github.io/dance-loop/
**Source:** https://github.com/musivane/dance-loop (MIT)  
**Requested hosting:** A small static site on a 0.5 vCPU / 512 MB VPS.

## What the project does

DanceLoop is a free, public, single-page web app for dancers who want to practice musical timing and repeat difficult phrases. Its interface is salsa-friendly: an eight-count display, adjustable beat grid, and loops of 8, 16, or 32 counts. Eight salsa counts span two bars of 4/4. The user chooses a local audio file, sees a waveform and tempo estimate, then practices with a loop, count-in, metronome, and adjustable playback speed. The speed control honestly changes both tempo and pitch.

An original synthesized demo lets visitors explore the app without supplying music. No copyrighted audio or commercial tracks are bundled.

## Who it is for

Individual dancers, practice partners, and dance teachers who want a lightweight practice aid without account registration. Keyboard controls, readable counts, and a responsive mobile layout support practice on common devices. Tempo estimates are approximate and can be corrected manually; this is not a claim of professional transcription accuracy.

## Hosting footprint and privacy

All decoding, analysis, synthesis, playback, and waveform drawing happen in the visitor's browser using WebAudio and JavaScript. The VPS only serves local HTML, CSS, JavaScript, and project documentation. There is no backend service, database, build process, server-side processing, or persistent user data. This architecture is intended to fit a 512 MB instance with a modest static file server; the actual server configuration and traffic must still be monitored.

DanceLoop does not upload, host, store, or share users' tracks. It has no accounts, cookies, analytics, trackers, third-party fonts, or CDN dependencies. Files remain in browser memory until replaced or the page is closed. A local file size limit and warnings help manage client memory. There is no music catalog, streaming service, or public upload endpoint.

## Attribution commitment

Within **7 days of VPS activation**, the homepage will display **Powered by Simafri VPS** and a working **Markleex** link using the URL supplied by the provider. The current homepage visibly labels both as pending attribution placeholders. Its Markleex `href="#"` is deliberately not a fabricated external link, and a TODO marks where the supplied URL must be inserted. Pending text will be updated after activation; the provider URL will be the explicit exception to the initial no-external-link placeholder policy. No third-party resources need to be embedded.

## Roadmap

DanceLoop is a public beta in active development. Planned next steps: a wrapped timeline that lays one song out evenly across about ten lanes so the whole track is visible at once, draggable markers that snap and auto-align to the beat grid, rhythm-correction controls, and downbeat/confidence diagnostics — an Advanced view alongside the simple practice view.

## Maintenance intent

Maintain the static site, review browser compatibility and accessibility, correct reproducible bugs, and monitor server resource use. Keep the operating system and static server patched, use appropriate HTTPS and static security headers when hosting is configured, and review any provider attribution requirements. No unsupported uptime, audience, performance, partnership, or hosting claims are made in this application.

The application source and synthesized demo are released under the MIT license. Users supply their own permitted audio for local practice.

---

## 繁體中文摘要（僅供 Vincent 審閱，不屬於申請內容）

DanceLoop 是給舞者的免費公開練習工具：載入本機音樂後在瀏覽器內分析節拍、顯示波形與 8-count、循環 8/16/32 counts 練習，附 count-in 與節拍器。所有音訊解碼與分析都在使用者裝置上完成，永不上傳、不儲存、不分享任何音樂；伺服器只提供靜態檔案，符合 512MB 小型 VPS。內建 demo 是原創合成節奏，無版權音樂。啟用後 7 天內首頁會掛上 Powered by Simafri VPS 與 Markleex 連結。申請送出前需確認：demo 頁面可公開存取、域名 TXT 驗證、attribution 連結在啟用後補上。
