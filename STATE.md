# DanceLoop public — state

Last updated: 2026-12-14 (Asia/Taipei)

## Where we are
Phase: **built, awaiting Vincent eyeball** (pre-deploy)

## Done
- [x] Domain claimed: musivane.us.ci (expires 2027-12-14, renewal window 2027-06-17)
- [x] Simafri eligibility proven: registrable domain (us.ci on Public Suffix List) + public TXT resolution
- [x] Project chosen: public DanceLoop rewrite (not AI Radar API, not private repo)
- [x] v1 built by Jarvis GPT-6.1 Sol from spec only (Astra paused ~2 days on Jarvis)
- [x] Estimator octave error fixed; synthetic click tracks 60–200 BPM verified in Node
- [x] Zero external requests (CSP connect-src 'none'), English UI, MIT
- [x] Simafri application draft in English (SIMAFRI-APPLICATION.md)

## Next (needs Vincent)
- [ ] Eyeball demo on phone/desktop (VM Chromium blocked, no screenshots)
- [ ] Approve public deploy (musivane.github.io) + Musivane GitHub repo
- [ ] Point musivane.us.ci at demo
- [ ] Approve and submit Simafri application

## Blocked / waiting
- Astra test: Jarvis paused gpt-6.3-astra ~2 days (from 2026-12-14)
- Simafri manual review + waitlist: unproven until application submitted

## Decisions (mini-ADR)
1. Browser-side analysis, no upload — solves 512MB limit + copyright/abuse + privacy in one move.
2. Fresh public rewrite, private repo never sent to Jarvis — alias isolation.
3. Light worker management: spec + boundaries + acceptance, Muse verifies and patches — heavy process deferred until evidence says otherwise.
4. Speed control labeled tempo+pitch honestly; no fake pitch-preserving claim.
