# Subtitle fonts

All fonts come from Google Fonts (github.com/google/fonts) and are licensed under the
SIL Open Font License 1.1 (text in OFL.txt; each font's own copyright is inside the file's name table).
Variable fonts were cut to one weight with `fonttools varLib.instancer`, because libass only uses the
default weight of a variable font. The catalog (names, size factors, alphabets) is in
packages/shared/src/fonts.ts; a font added here must be added there too.

Montserrat, Manrope, Rubik, Oswald, Playfair Display, Unbounded, Russo One, Prosto One, Comfortaa,
Noto Sans, Bebas Neue, Amiri, Amiri Quran, Scheherazade New, Noto Naskh Arabic, Reem Kufi,
Noto Kufi Arabic, Cairo, Tajawal, Aref Ruqaa, Lalezar.

2026-12-12 (static instances from the Google Fonts API, fonts.gstatic.com; OFL 1.1, Permanent Marker Apache 2.0):
Lobster, Marck Script, Bad Script, Caveat, Amatic SC, Pacifico, Yeseva One, Ruslan Display, Philosopher, Lora, Alice, Kelly Slab, Exo 2, Fira Sans, Raleway, Nunito, Jost, Golos Text, Onest, Inter, Roboto Condensed, PT Sans Narrow, Dela Gothic One, Rubik Mono One, Seymour One, Pattaya, Neucha, Press Start 2P, Rubik Wet Paint, Rubik Glitch, Rubik Moonrocks, Anton, Archivo Black, Bangers, Permanent Marker, Lilita One, Titan One, Black Ops One, Poppins, Abril Fatface, Righteous, Cinzel Decorative, Monoton, Bungee Shade, Fredericka the Great, Reem Kufi Fun, Rakkas, Jomhuria, Lemonada, Marhey, Blaka, Katibeh, Badeen Display, Changa, El Messiri, Mada, Harmattan, Almarai, Readex Pro, Baloo Bhaijaan 2, IBM Plex Sans Arabic, Alexandria, Kufam, Lateef, Mirza, Vibes.

2026-12-13 (github.com/google/fonts, OFL 1.1; Cormorant Garamond cut to SemiBold 600 with varLib.instancer --update-name-table):
Forum, Cormorant Garamond, Tenor Sans.

2026-12-16 (github.com/google/fonts, OFL 1.1; Ysabeau and Cinzel cut to SemiBold 600 with varLib.instancer, names set to «Ysabeau SemiBold» / «Cinzel SemiBold»):
Prata, Old Standard TT, Ysabeau, Marcellus, Cinzel.

2026-12-17 (github.com/google/fonts, OFL 1.1; Noto Sans Arabic cut to Bold 700, width 100 with varLib.instancer --update-name-table):
Noto Sans Arabic (все знаки Корана, как Noto Naskh/Kufi: в font-gaps не нужен).

2026-12-22: Golos Text Medium (500), cut from the variable font of github.com/google/fonts (ofl/golostext) with
`fonttools varLib.instancer`: the footnote «Источник» of a reel. Not in the catalog of subtitle fonts.
