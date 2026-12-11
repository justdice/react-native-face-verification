# Contributing

Contributions are always welcome, no matter how large or small!

This package is maintained by justdice for its own use. Issues and pull requests are reviewed on a
best-effort basis, with no response-time target. External pull requests are welcome; changes to
the API or implementation start as an issue (see [Sending a pull request](#sending-a-pull-request)).

We want this community to be friendly and respectful to each other. Please follow it in all your interactions with the project. Before contributing, please read the [code of conduct](./CODE_OF_CONDUCT.md).

## Development workflow

This project is a monorepo managed using [Yarn workspaces](https://yarnpkg.com/features/workspaces). It contains the following packages:

- The library package in the root directory.
- An example app in the `example/` directory.

To get started with the project, make sure you have the correct version of [Node.js](https://nodejs.org/) installed. See the [`.nvmrc`](./.nvmrc) file for the version used in this project.

Run `yarn` in the root directory to install the required dependencies for each package:

```sh
yarn
```

> Since the project relies on Yarn workspaces, you cannot use [`npm`](https://github.com/npm/cli) for development without manually migrating.

The [example app](/example/) demonstrates usage of the library. You need to run it to test any changes you make.

It is configured to use the local version of the library, so any changes you make to the library's source code will be reflected in the example app. Changes to the library's JavaScript code will be reflected in the example app without a rebuild, but native code changes will require a rebuild of the example app.

If you want to use Android Studio or Xcode to edit the native code, you can open the `example/android` or `example/ios` directories respectively in those editors. To edit the Objective-C or Swift files, open `example/ios/FaceVerificationExample.xcworkspace` in Xcode and find the source files at `Pods > Development Pods > react-native-face-verification`.

To edit the Java or Kotlin files, open `example/android` in Android studio and find the source files at `react-native-face-verification` under `Android`.

You can use various commands from the root directory to work with the project.

To start the packager:

```sh
yarn example start
```

To run the example app on Android:

```sh
yarn example android
```

To run the example app on iOS:

```sh
yarn example ios
```

To confirm that the app is running with the new architecture, you can check the Metro logs for a message like this:

```sh
Running "FaceVerificationExample" with {"fabric":true,"initialProps":{"concurrentRoot":true},"rootTag":1}
```

Note the `"fabric":true` and `"concurrentRoot":true` properties.

Make sure your code passes TypeScript:

```sh
yarn typecheck
```

To check for linting errors, run the following:

```sh
yarn lint
```

To fix formatting errors, run the following:

```sh
yarn lint --fix
```

### Running with New Architecture off

This package registers its native module for both the classic bridge and the New Architecture (see
[ADR 0001](./docs/adr/0001-native-module-architecture.md)), so both paths need checking. CI builds
the example app each way — `build-android` / `build-ios` with New Architecture on,
`build-android-new-arch-off` / `build-ios-new-arch-off` with it off — but a build-only check can't
catch a registration gap: a native module that fails to register still builds, and only breaks when
the app calls it. So confirm the runtime path by hand as well.

On Android:

```sh
ORG_GRADLE_PROJECT_newArchEnabled=false yarn example android
```

On iOS:

```sh
cd example/ios
RCT_NEW_ARCH_ENABLED=0 bundle exec pod install
cd ../..
yarn example ios
```

In the Metro logs, confirm `"fabric":false` — the inverse of the New-Architecture-on check above,
which proves the app really launched with it off rather than merely being passed the flag.

Then confirm the native module itself resolves under classic-bridge registration: temporarily add
`console.log(multiply(3, 7))` (imported from `@justdice/react-native-face-verification`, as in the
[README usage example](README.md#usage)) somewhere on the example app's render path, reload, and
check the Metro logs for `21`. A missing or broken classic-bridge registration surfaces here as an
exception or `undefined` instead. Drop the temporary log line afterwards — it's a manual check, not
something to commit.

### Scripts

The `package.json` file contains various scripts for common tasks:

- `yarn`: setup project by installing dependencies.
- `yarn typecheck`: type-check files with TypeScript.
  - `yarn lint`: lint files with [ESLint](https://eslint.org/).
    - `yarn example start`: start the Metro server for the example app.
- `yarn example android`: run the example app on Android.
- `yarn example ios`: run the example app on iOS.
  
### Publishing a release

Releases are cut by a maintainer manually triggering the **Release** workflow from the Actions
tab (`workflow_dispatch` only — never automatic on push or merge). It builds the package and runs
[`release-it`](https://github.com/release-it/release-it) non-interactively to bump the version,
create a git tag, and publish to npm — with release notes generated from the conventional commit
history (they land on the GitHub release; no `CHANGELOG.md` file is committed).

The workflow's optional **version** input sets the exact version, e.g.
`gh workflow run release.yml -f version=0.2.0`. Leave it empty to let `release-it` pick the bump
from the conventional commits since the last tag.

That workflow publishes through [npm trusted publishing](https://docs.npmjs.com/trusted-publishers)
(OIDC), with a provenance attestation, so no npm token is stored in the repo or its secrets. It
needs this repo and `.github/workflows/release.yml` registered as a trusted publisher on the npm
settings page of `@justdice/react-native-face-verification`. That is a one-time manual step for
whoever holds org npm publish rights, and is not automated by anything in this repo.

To preview a release plan locally without publishing or needing any credentials:

```sh
yarn release-it --dry-run --ci
```

### Installing a pre-release build

To try a change before it's published to npm, or to inspect the exact tarball contents before a
real release, someone with write access triggers the **Pre-release** workflow from the Actions tab
(or `gh workflow run pre-release.yml`). It builds the package and uploads the exact `npm pack`
output — e.g. `justdice-react-native-face-verification-0.1.0.tgz` — as a downloadable Actions
artifact. No npm credentials are needed: nothing gets published to npm and no git tag is created.

**Extracting the downloaded artifact:** GitHub always wraps an Actions artifact in a `.zip` for
download. If you double-click that zip in Finder, macOS hands it to Archive Utility, which
doesn't stop at one unzip — it also recognizes the `.tgz` inside as a further compressed archive
and un-tars *that* too, leaving you with the package's raw source files (`android/`, `ios/`,
`lib/`, ...) instead of the tarball itself. To get the actual `.tgz`, do one of:

- Download with the GitHub CLI, which extracts it correctly on its own:

  ```sh
  gh run download <run-id> --repo justdice/react-native-face-verification
  ```

  (find `<run-id>` via `gh run list --workflow=pre-release.yml`, or from the run's URL in the
  Actions tab)

- Or download the artifact zip from the Actions UI and extract it from Terminal instead of
  Finder:

  ```sh
  unzip <artifact>.zip
  ```

Once you have the `.tgz`, install it directly:

```sh
npm install /path/to/justdice-react-native-face-verification-<version>.tgz
```

### Sending a pull request

> **Working on your first pull request?** You can learn how from this _free_ series: [How to Contribute to an Open Source Project on GitHub](https://app.egghead.io/playlists/how-to-contribute-to-an-open-source-project-on-github).

When you're sending a pull request:

- Prefer small pull requests focused on one change.
- Verify that linters and tests are passing.
- Review the documentation to make sure it looks good.
- Follow the pull request template when opening a pull request.
- For pull requests that change the API or implementation, discuss with maintainers first by opening an issue.
- Use a [conventional commit](https://www.conventionalcommits.org/) title, such as
  `fix: handle an expired session` or `feat: add a timeout option`, and conventional commit
  messages too. The release notes are generated from the conventional commits on `main`, so
  `feat:` and `fix:` are what show up in them.
