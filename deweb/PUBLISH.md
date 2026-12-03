# DeWEB (TAP-10) publish — status and exact costs

> **STATUS UPDATE — PUBLISHED 3 Dec 2026.** The publish described below as
> "held" was subsequently funded from the demo principal (7.5 USDT0 → OKB
> swap, Variou's go) and executed on 3 Dec 2026. The dashboard is live at
> https://1-0xB57A16b229594393D6aed95FD3279442c470De8d.tapekit.org/
> (container `0xC8888e01dAf0E3386EDD8E1986527067b7535620`; content SHA-256
> `fdea6d857064d3a92a60ea02313c7d5f24603bff02c01a40ef4cf408f9a233ad`;
> on-chain read-back byte-identical). Full record: `../deweb-publish-log.md`.
> The pre-publish status and cost analysis below are kept as the historical
> decision record and are superseded by this note.

**Status (historical, pre-publish): package built, NOT published.** The container-open fee was checked
live on-chain on 3 Dec 2026; publishing is held as Variou's decision (see the
math below). Nothing was spent.

## The package

- `index.html` — the live verdict dashboard, byte-identical to
  `../dashboard/index.html` (single self-contained file, no external assets;
  reads X Layer state via public RPC). Size 15,303 bytes → fits in a single
  ~24 KB DeWEB chunk.
- `deweb.manifest.json` — TAP-10 manifest with the file's SHA-256.

## Verified on-chain facts (X Layer, 3 Dec 2026)

| Fact | Value |
|---|---|
| Container opener (X Layer) | `0x536adD8F30f03b69f6fbF29d425A816A0dC50106` |
| `opener.FEE()` — read live | **0.08 OKB exactly** (80,000,000,000,000,000 wei) |
| Host circuit | #1 (`size_le`) on processor `0xB57A16b229594393D6aed95FD3279442c470De8d` |
| Container (ERC-6551, `opener.accountOf(processor, 1)`) | `0xC8888e01dAf0E3386EDD8E1986527067b7535620` |
| `opener.isOpened(processor, 1)` | **false** — container not opened |
| Agent wallet OKB balance at check | 0.0875258840 OKB |
| Gateway form once published | `1-0xB57A16b229594393D6aed95FD3279442c470De8d.tapekit.org` |

## Cost math (why publishing is held)

- Open fee: 0.080000 OKB → leaves 0.007526 OKB *before* gas.
- Still to pay after opening: `open()` gas, plus the SiteRegistry upload
  transaction(s) that store the file's chunk(s) on-chain (data-writing
  transactions; X Layer gas is cheap — Day-3's ≈5.2 M gas cost ≈0.000147
  OKB — but the exact upload cost is only knowable at send time).
- Rule for Day 4: publish only if total cost leaves ≥ 0.005 OKB reserve.
  The fee alone consumes 91.4 % of the wallet and leaves a 0.0025 OKB
  margin over the reserve floor — one upload transaction more expensive
  than the Day-3 average breaks the floor, and the wallet would be left
  with no working headroom for the remaining event days (caps changes,
  further demo trades, the submission-day run).

**Decision recorded:** build the package (done), hold the publish. To
publish later, either top the wallet up by ~0.08 OKB (keeping the current
balance as working funds) or accept the thin reserve — then: call
`open(processor, 1)` on the opener with 0.08 OKB, upload `index.html` to
the SiteRegistry under the container above, and the dashboard is live at
the TapeKit gateway. Estimated total additional need: ≈ 0.081 OKB.
