# Put Filter Detective on GitHub

The source archive is a repository snapshot. It does not contain a Git history, account details or signing keys.

1. Extract the source ZIP. Open the **FilterDetective** folder that contains README.md, src, native, docs, tools and the hidden .github directory.
2. Create an empty repository on GitHub. A suggested name is **filter-detective**. Choose your own visibility. Leave the initial README, .gitignore and license options empty to avoid an extra root commit.
3. In a terminal inside the extracted folder, replace YOUR-USERNAME below with your account. Authenticate using your normal GitHub sign-in. Do not put credentials in the URL.

```sh
git init -b main
git add .
git status --short
git commit -m "Add Filter Detective 2.0.0"
git remote add origin https://github.com/YOUR-USERNAME/filter-detective.git
git push -u origin main
```

Review the staged list before the commit. Verify that it includes .github/workflows/build.yml, .gitignore and both native hosts. The project does not need private photos, the build folder or credentials. On an existing repository, use a new branch and review the changes first.

If you prefer a graphical client, use GitHub Desktop to create a repository in the extracted folder and publish it. Confirm the hidden workflow file appears in the commit. Uploading only the ZIP as a file will leave the source compressed.

## Build and share

Open the Actions tab after the first push. The workflow checks the browser edition and builds ZIPs. It uses a Linux runner for Windows cross-compilation and a Mac runner for the macOS app. You can also select Build desktop packages and Run workflow manually. No publishing credentials are needed. Review GitHub Actions usage and billing before enabling automation, especially for private repositories.

Use the Windows and macOS ZIPs as **release assets**. In Releases, create a tag such as v2.0.0 from the tested commit. Attach the matching ZIPs, describe known limitations and test each download on its target platform. Workflow artifacts may wrap each release ZIP in an extra archive. Attach the inner ZIP. The source and workflow do not publish a release automatically.

If you want a web version, docs/index.html is self-contained. You can enable GitHub Pages for the docs directory separately. Check what is public first. No site was published as part of this build.

Select a project license deliberately. If you use your own organization identifier, update the bundle identifier in tools/build.py before signing. For public distribution, sign the Windows executable with your own trusted publisher identity and use an Apple Developer ID plus notarization on macOS. Never commit signing files.

GitHub documentation:
- https://docs.github.com/en/migrations/importing-source-code/using-the-command-line-to-import-source-code/adding-locally-hosted-code-to-github
- https://docs.github.com/en/repositories/releasing-projects-on-github/managing-releases-in-a-repository
