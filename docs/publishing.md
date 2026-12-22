# Publish ReverseTrace Next as a static website

The browser workbench is a static HTML, CSS and JavaScript application. A GitHub Pages deployment does not need the Python loopback server, agent environment or Node.js build step.

## GitHub Pages

1. Review the tracked files with `git ls-files`. Do not publish real board photos, project archives, `Agent_Workspace`, local environments or credentials.
2. Push the reviewed source to your public repository only when you intend to publish it.
3. In the repository, open **Settings → Pages**. Select **Deploy from a branch**, select the intended branch and **/ (root)**, then save.
4. After Pages reports a successful deployment, follow the published URL shown there.

The root index, relative asset paths and `.nojekyll` file are ready for static hosting. See [GitHub's Pages documentation](https://docs.github.com/en/pages/getting-started-with-github-pages/configuring-a-publishing-source-for-your-github-pages-site).

## Verify the published copy

- Open the published URL under its real repository subpath.
- Create a session with synthetic images; verify Crop, Align, Wipe, 3D Stack, ruler and annotations.
- Switch language and open the Agent Guide. Check that its back link returns to the same deployment.
- Export the project, reload the page, and import the archive into an independent session.
- Check the browser network panel: importing local photographs should not upload them to the host.

Local and hosted origins have separate browser storage. Back up projects before migrating; importing the archive restores editable project data, not the undo stack.

## What is not deployed

CLI, Python vision tools and the local stdio MCP server require the optional local agent setup. GitHub Pages serves static files and does not execute the Python tools. Hosted users can still use every browser editing and inspection feature without local deployment.

No private board assets are required to publish or demonstrate the application.
