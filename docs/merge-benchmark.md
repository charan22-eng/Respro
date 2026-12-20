# How often does file overlap predict a Git conflict?

In this sample, **11 of 27 shared-file warnings merged cleanly**. Respro's trial merge agreed with the working-tree result on all 100 parent pairs. Reviewers can use overlap to coordinate work and reserve conflict warnings for a failed trial merge.

| Method | True conflicts | Clean pairs | False alarms | Missed conflicts | Precision | Recall |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Any shared path | 16 | 73 | 11 | 0 | 59.26% | 100% |
| Respro trial merge | 16 | 84 | 0 | 0 | 100% | 100% |

Both methods covered 100 of 100 pairs. All 16 conflict file sets matched. The production simulator returns at most 25 paths per conflict, so larger file sets could differ.

[Per-commit results](merge-results.json) · [Shared path with a clean replay](https://github.com/pallets/flask/commit/514fc6b3e8402e4c646d5284e97a4f0ab50a7c4b) · [Conflict on replay](https://github.com/pallets/flask/commit/6a2f545bfd8ed31e19066a299296917e034aca58)

## Reproduce

From the Respro root with Node 24 and recent Git, use a fresh local directory for the source history. The benchmark reads files from a local Git repository. Use a trusted copy, keep it available for the whole run and avoid pruning its objects during replay.

```sh
npm ci --prefix server
git clone --bare --single-branch --no-tags https://github.com/pallets/flask.git ../flask-history.git
node server/scripts/merge-benchmark.js ../flask-history.git 49943b5a94413a530761350f04e896f76e8d620e 100 > replay.json
```

The [runner](../server/scripts/merge-benchmark.js) takes the first 100 two-parent commits in topological order from the pinned Flask revision. It uses a disposable clone and leaves the source checkout untouched. Each comparison uses the two parents before any recorded resolution.

1. The baseline checks both diffs from their merge base for a common path, treating renames as deletion and addition.
2. Respro calls its production `inspectMerge` function, which runs `git merge-tree --write-tree`.
3. The reference checks out the first parent and runs `git merge --no-commit --no-ff` with the second. A conflict requires exit code 1 and unmerged paths in the index.

A failed reference is excluded. An unavailable forecast lowers coverage. Precision and recall use scored pairs and return null when undefined. Missing results or classification mismatches cause a nonzero exit. CI checks the stored counts and replays a small generated history offline.

## Second sample from Click

On [30 Click merges](click-results.json), Respro reproduced the two conflicts and 28 clean outcomes. Both conflict file sets matched. A shared-path check flagged seven pairs, including five false alarms. The two samples together cover 130 parent pairs, 18 conflicts and 16 false alarms from the shared-path check. Both projects belong to the Pallets ecosystem, and the small number of conflicts limits precision estimates.

Run from the same Respro checkout after installing the server dependencies.

```sh
git clone --bare --single-branch --no-tags https://github.com/pallets/click.git ../click-history.git
node server/scripts/merge-benchmark.js ../click-history.git 656c391b60c93f2cb052967f7e9c66a8d678900d 30 > click-replay.json
```

## How long did the trial merge take?

| Project | Pairs | Median (ms) | p95 (ms) | Maximum (ms) |
| --- | ---: | ---: | ---: | ---: |
| Flask | 100 | 64.231 | 123.027 | 179.428 |
| Click | 30 | 68.731 | 115.599 | 125.720 |

Each pair ran once in sequence on Windows with Node 24 and Git 2.56.0. The timer starts immediately before the call to `inspectMerge` and ends after it returns, including the Git subprocess and output parsing. It excludes fetching, checkout, the separate validation merge, queueing and network latency. The prior checkout can warm the filesystem cache. Treat these as workstation measurements.

Both JSON files include each elapsed time in `inspectMs`. Tests recompute the nearest-rank percentiles and both confusion matrices from those rows. All 130 decisions matched the earlier untimed run.

## Limits

Git 2.56.0 on Windows produced the recorded results. Both merge methods use Git's own machinery. This measures agreement for specific commits from Flask and Click. It cannot establish the original GitHub review state, predict future pushes, detect semantic bugs or generalize to all repositories. Squash merges and abandoned changes are absent from this sample.
