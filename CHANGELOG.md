## [1.6.0](https://github.com/ExaDev/repo-index/compare/v1.5.1...v1.6.0) (2026-11-30)

### Features

- count an organisation's members with authors [@members](https://github.com/members) ([012dc4c](https://github.com/ExaDev/repo-index/commit/012dc4ca09682ab0849a7b4fcdac876bb7a35533))

## [1.5.1](https://github.com/ExaDev/repo-index/compare/v1.5.0...v1.5.1) (2026-11-30)

### Bug Fixes

- pass the App id to the token action without its deprecated input ([367c7ce](https://github.com/ExaDev/repo-index/commit/367c7ce2bf905a582491b5a3b16b30d08b17f831))

## [1.5.0](https://github.com/ExaDev/repo-index/compare/v1.4.2...v1.5.0) (2026-11-30)

### Features

- count only the chosen authors and list the past year by default ([fefaf56](https://github.com/ExaDev/repo-index/commit/fefaf56fc3b94ba27aa9062146344fb64f3a145e))

### Bug Fixes

- retry a dependency graph query that GitHub reports as timed out ([14acde9](https://github.com/ExaDev/repo-index/commit/14acde98069af178cc3e1135c87ec2250487b5a4))

## [1.4.2](https://github.com/ExaDev/repo-index/compare/v1.4.1...v1.4.2) (2026-11-25)

### Bug Fixes

- ignore the generated index region when finding README mentions ([278c9f7](https://github.com/ExaDev/repo-index/commit/278c9f7b1ba2364333b7ca4f23b93c546942cddb))

## [1.4.1](https://github.com/ExaDev/repo-index/compare/v1.4.0...v1.4.1) (2026-11-25)

### Build System

- override katex and minimatch to patched releases ([1c1d2cf](https://github.com/ExaDev/repo-index/commit/1c1d2cf8449c68833d80d22d4d160dfa50e43b4a))

## [1.4.0](https://github.com/ExaDev/repo-index/compare/v1.3.2...v1.4.0) (2026-11-23)

### Features

- log-scale commit volume in the activity score ([40e7e6a](https://github.com/ExaDev/repo-index/commit/40e7e6a7eeff8b0d8c44cda585eaf2c09273697e))

### Bug Fixes

- retry empty or truncated GraphQL responses ([34278e4](https://github.com/ExaDev/repo-index/commit/34278e4c9528bc25c5f9b90e85db3d22a1c46b31))

## [1.3.2](https://github.com/ExaDev/repo-index/compare/v1.3.1...v1.3.2) (2026-11-23)

### Bug Fixes

- skip dependencies whose repository GitHub forbids the token to see ([9d13d96](https://github.com/ExaDev/repo-index/commit/9d13d96e4df53231eca667bd2cffe875aa83c576))

## [1.3.1](https://github.com/ExaDev/repo-index/compare/v1.3.0...v1.3.1) (2026-11-23)

### Bug Fixes

- retry GitHub's transient query errors, not only server error statuses ([8039c63](https://github.com/ExaDev/repo-index/commit/8039c63955fb20caaa60b581d775b9eed726a0f6))

## [1.3.0](https://github.com/ExaDev/repo-index/compare/v1.2.0...v1.3.0) (2026-11-23)

### Features

- group by activity by default and show topics in a column ([1966f08](https://github.com/ExaDev/repo-index/commit/1966f0801573dcad85d1e8487e8f3bab5855b0f7))

## [1.2.0](https://github.com/ExaDev/repo-index/compare/v1.1.3...v1.2.0) (2026-11-23)

### Features

- show relationships between listed repositories and guard private references ([f3db6c0](https://github.com/ExaDev/repo-index/commit/f3db6c0c88b9517f6a32fb3900e20ba62bcd6631))

## [1.1.3](https://github.com/ExaDev/repo-index/compare/v1.1.2...v1.1.3) (2026-11-23)

### Build System

- **deps:** update dev dependencies to patched versions ([5d00bd8](https://github.com/ExaDev/repo-index/commit/5d00bd802cd5b6e39425d2ddd8fafdeee089e38b))

## [1.1.2](https://github.com/ExaDev/repo-index/compare/v1.1.1...v1.1.2) (2026-11-23)

### Build System

- **deps:** bump the npm_and_yarn group across 1 directory with 3 updates ([6fe89cf](https://github.com/ExaDev/repo-index/commit/6fe89cfc95c5b95606d56fcfc87e4329c4a73788))

## [1.1.1](https://github.com/ExaDev/repo-index/compare/v1.1.0...v1.1.1) (2026-11-21)

### Bug Fixes

- request read-only Contents on the App token for the activity sort ([4b22361](https://github.com/ExaDev/repo-index/commit/4b22361594f4d977a7f39d52fbe2f5b03f237941))

## [1.1.0](https://github.com/ExaDev/repo-index/compare/v1.0.1...v1.1.0) (2026-11-21)

### Features

- sort by activity with a recency half-life by default ([cf85a35](https://github.com/ExaDev/repo-index/commit/cf85a355c676cb04895c25b6ed0294bf5b81c5d7))

## [1.0.1](https://github.com/ExaDev/repo-index/compare/v1.0.0...v1.0.1) (2026-11-21)

### Bug Fixes

- refuse visibility all when only the default token is available ([7697293](https://github.com/ExaDev/repo-index/commit/76972936c05ff52db6efa9a2bc938ce7c6daa250))

## 1.0.0 (2026-11-21)

### Features

- generate a grouped index of an owner's repositories into README regions ([e280535](https://github.com/ExaDev/repo-index/commit/e280535ebd231775cb84d3461978cac617fdfa62))

### Documentation

- add README and licence ([2231f5e](https://github.com/ExaDev/repo-index/commit/2231f5ed532bd56c3aaa4933e63764b257ef00e8))
- show the no-secret workflow first and document markers, dry runs and credentials ([65be54b](https://github.com/ExaDev/repo-index/commit/65be54b9bc0b283c7d24912e856247f868578874))

### Build System

- add TypeScript, lint, format, commit and release tooling ([4ee3dc2](https://github.com/ExaDev/repo-index/commit/4ee3dc22b688f6d5660c260884f8798d5a5bc072))

### Continuous Integration

- check types, lint, format and tests, and release with semantic-release ([8bcd744](https://github.com/ExaDev/repo-index/commit/8bcd744246c092a69cdf942b0de5bbb69f7ba93c))
- install dependencies before running the tests ([3ed9b72](https://github.com/ExaDev/repo-index/commit/3ed9b72b0c4f1110e112b1ca9c0a1ff9960058b6))
