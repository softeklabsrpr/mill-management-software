// Publishes the site: builds dist/ and pushes it as one new commit on the gh-pages branch
// (GitHub Pages serves that branch). Run: npm run deploy
// The commit is made with git plumbing and a temporary index, so your working tree, index and
// current branch are not touched, and gh-pages only ever moves forward (no force push).
'use strict';

const { execFileSync } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');

const root = path.join(__dirname, '..');
const dist = path.join(root, 'dist');
const git = (args, opts = {}) => execFileSync('git', args, { cwd: root, encoding: 'utf8', ...opts }).trim();

if (git(['status', '--porcelain', '--untracked-files=no'])) {
  console.error('Commit your changes first: the deployed site should match a commit on main.');
  process.exit(1);
}
execFileSync('npm', ['run', 'build'], { cwd: root, stdio: 'inherit' });
fs.writeFileSync(path.join(dist, '.nojekyll'), ''); // serve files as they are (no Jekyll)

const index = path.join(os.tmpdir(), `mill-deploy-index-${process.pid}`);
const env = { ...process.env, GIT_INDEX_FILE: index };
const gitDir = git(['rev-parse', '--absolute-git-dir']);
try {
  execFileSync('git', ['--git-dir', gitDir, '--work-tree', dist, 'add', '-A', '--force', '.'], { cwd: dist, env });
  const tree = execFileSync('git', ['--git-dir', gitDir, 'write-tree'], { env, encoding: 'utf8' }).trim();
  const remote = git(['ls-remote', 'origin', 'refs/heads/gh-pages']);
  const parent = remote ? (git(['fetch', '-q', 'origin', 'gh-pages']), git(['rev-parse', 'FETCH_HEAD'])) : null;
  if (parent && git(['rev-parse', parent + '^{tree}']) === tree) {
    console.log('gh-pages already has this build. Nothing to deploy.');
    process.exit(0);
  }
  const { version } = require('../package.json');
  const msg = `Deploy v${version} (main ${git(['rev-parse', '--short', 'HEAD'])})`;
  const commit = git(['commit-tree', tree, ...(parent ? ['-p', parent] : []), '-m', msg]);
  execFileSync('git', ['push', 'origin', `${commit}:refs/heads/gh-pages`], { cwd: root, stdio: 'inherit' });
  console.log(`${msg}: pushed ${commit.slice(0, 7)} to gh-pages.`);
} finally {
  fs.rmSync(index, { force: true });
}
