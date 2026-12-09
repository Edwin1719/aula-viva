# 3D tutor avatars

All four tutor avatars are Microsoft Rocketbox models, converted from the
original FBX assets to VRM 0.x by
[Shapeweld](https://shapeweld.com/free-vrm-models/rocketbox).

| Archivo | Persona | Modelo Rocketbox |
|---|---|---|
| `elena.vrm` | Dra. Elena Vance | Business Female 01 |
| `mateo.vrm` | Prof. Mateo Solís | Male Adult 16 |
| `clara.vrm` | Profa. Clara Moreau | Business Female 02 |
| `sebastian.vrm` | Dr. Sebastián Thorne | Business Male 03 |

## Origen y licencia

- Source: [Microsoft Rocketbox](https://github.com/microsoft/Microsoft-Rocketbox)
- License: MIT — see [`Rocketbox-LICENSE.md`](./Rocketbox-LICENSE.md)
- Conversion: Shapeweld's public Rocketbox VRM catalogue

## Compatibilidad

The models include the VRM 0.x vowel expressions (`a`, `i`, `u`, `e`, `o`),
blink and emotions. `@pixiv/three-vrm` maps them to the VRM 1.0 names used by
the avatar component, so the existing lip-sync pipeline works unchanged.

To use a different character, replace the corresponding file or point
`avatarModelUrl` in `src/data/personas.ts` to another VRM 1.0 or VRM 0.x model
that includes `aa`, `ih`, `ou`, `ee`, `oh` and `blink` (or their VRM 0.x
equivalents).
