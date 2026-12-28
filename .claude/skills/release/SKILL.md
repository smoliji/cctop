---
name: release
description: Use when cutting a new cctop release (bumping the version in package.json).
---

Bump `version` in `package.json`, move the `## [Unreleased]` entries in `CHANGELOG.md` under a new `## [x.y.z] - <date>` heading, then run `assets/demo/make.sh`: the README demo shows the version in its header, so CI's `make.sh --check` fails until the images are rendered again. Commit all three as `Release x.y.z`.
