# LearnHarness Mastery Atlas

A local-first plugin project for evidence-led assessment of durable and transferable understanding. Mastery Atlas treats learner evidence as authoritative history and mastery/retention as separate, rebuildable projections. It does not inherit the existing Mastery plugin's numeric scoring.

## Status

Early foundation only. The repository currently contains strict domain contracts for entities, rubrics and deterministic criterion/dimension projections, plus a host adapter boundary. It is not yet an installable or functionally complete LearnHarness plugin. See [`ROADMAP.md`](ROADMAP.md) and [`docs/host-integration.md`](docs/host-integration.md).

## Development

Requires Node.js and npm. Run `npm install`, then `npm run typecheck`, `npm test`, and `npm run build`. The packaged CommonJS backend must be matched to and tested against a specific LearnHarness API SDK before setting a supported minimum app version.

## Data and privacy

The intended persistence location is the plugin-owned `ctx.dataDirectory`; session transcripts should be read through the documented read-only host learning API. Model assessment may transmit only relevant learner context to the model provider selected in LearnHarness. No telemetry is planned. See host integration notes for known constraints.

## Limitations

Model assessments can be wrong; written responses do not reveal all knowledge or external assistance. Absence of evidence is not evidence of deficiency. Confidence is ordinal evidence sufficiency, not a calibrated probability. Retention scheduling will be a verification prompt, not a psychometric estimate. No scientific validation is claimed.
