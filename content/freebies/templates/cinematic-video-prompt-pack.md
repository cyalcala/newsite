# Cinematic Video Prompt Pack (Original River Template)

- **Version:** 1.0.0
- **Date:** 2026-11-28
- **License Notice:** owner-approved (`CC0-1.0`, 2026-11-29)
- **Compatible Tools:** Wan2.1 / Wan2.2, LTX-Video, ComfyUI, Google AI Studio, Runway (free credits), Pika, Luma Dream Machine

---

## Template 1: Establishing Product / Scene Shot (`16:9` or `9:16`)

```text
{{shot_size}} shot of {{subject}} in {{setting}}, {{camera_movement}}, illuminated by {{lighting_style}}, captured on {{lens_look}}, natural color palette, realistic surface textures, subtle ambient motion in {{secondary_motion}}. Aspect ratio {{aspect_ratio}}.
```

### Negative / Avoid Guidance (for local diffusion pipelines)

```text
warped hands, flickering edges, text artifacts, over-saturated neon bloom, sudden camera jump, watermarks
```

### Example Filled Prompt (Local Specialty Coffee Pour)

> Medium close-up shot of a ceramic pour-over dripper steaming on a weathered narra wood counter in a sunlit Manila morning cafe, slow 15-degree push-in, illuminated by soft warm window side-light, captured on 50mm f/2.0 cinema lens look, natural color palette, realistic surface textures, subtle ambient motion in rising steam and shifting leaf shadows. Aspect ratio 9:16.

---

## Template 2: Character / Presenter Continuity Frame (`16:9`)

```text
{{shot_size}} framing of {{subject_description}} wearing {{wardrobe}}, seated at {{environment}}, {{expression_and_action}}, {{lighting_style}}, steady tripod lock-off, crisp eye focus, shallow depth of field, documentary realism.
```

---

## Iteration Guidance

1. Change **one variable per test render** (movement OR lighting, never both simultaneously).
2. Keep clip prompts focused on **one clear physical action** over 3–5 seconds; multi-action prompts cause temporal morphing in lightweight models.
3. On phone-only or no-GPU setups, draft and validate your 3-shot sequence in `/freebies/lab/shot-list/` before spending limited hosted free credits.
