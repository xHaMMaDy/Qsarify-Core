# Bundled application fonts

These WOFF2 files are the Latin/subset assets for the 13 font families used by QSARify's current application layout. They are served from the same origin so a clean production build no longer needs to contact Google Fonts.

Each family's upstream SIL Open Font License 1.1 text is stored in `licenses/` under its family slug. The generated local `@font-face` rules preserve the upstream subset declarations and point at these files. Do not remove the accompanying license files or imply that the font licenses cover QSARify branding or application code.

| Family | Upstream source | License file |
|---|---|---|
| Inter | https://github.com/google/fonts/tree/main/ofl/inter | `licenses/inter-OFL.txt` |
| Montserrat | https://github.com/google/fonts/tree/main/ofl/montserrat | `licenses/montserrat-OFL.txt` |
| JetBrains Mono | https://github.com/google/fonts/tree/main/ofl/jetbrainsmono | `licenses/jetbrainsmono-OFL.txt` |
| Audiowide | https://github.com/google/fonts/tree/main/ofl/audiowide | `licenses/audiowide-OFL.txt` |
| Space Grotesk | https://github.com/google/fonts/tree/main/ofl/spacegrotesk | `licenses/spacegrotesk-OFL.txt` |
| Share Tech | https://github.com/google/fonts/tree/main/ofl/sharetech | `licenses/sharetech-OFL.txt` |
| Outfit | https://github.com/google/fonts/tree/main/ofl/outfit | `licenses/outfit-OFL.txt` |
| Orbitron | https://github.com/google/fonts/tree/main/ofl/orbitron | `licenses/orbitron-OFL.txt` |
| Rajdhani | https://github.com/google/fonts/tree/main/ofl/rajdhani | `licenses/rajdhani-OFL.txt` |
| Bebas Neue | https://github.com/google/fonts/tree/main/ofl/bebasneue | `licenses/bebasneue-OFL.txt` |
| Poppins | https://github.com/google/fonts/tree/main/ofl/poppins | `licenses/poppins-OFL.txt` |
| Sora | https://github.com/google/fonts/tree/main/ofl/sora | `licenses/sora-OFL.txt` |
| Exo 2 | https://github.com/google/fonts/tree/main/ofl/exo2 | `licenses/exo2-OFL.txt` |

The exact URL filenames referenced by `../app/qsarify-local-fonts.css` are content-hashed to track the checked-in font build. This directory must remain complete with that stylesheet.
