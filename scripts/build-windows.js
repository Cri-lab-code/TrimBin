const { packager } = require('@electron/packager');
const path = require('path');
const { execSync } = require('child_process');
const fs = require('fs');

const APP_NAME = 'TrimBin';
const APP_VERSION = '1.1.0';

const PACKAGER_CONFIG = {
  dir: path.resolve(__dirname, '..'),
  name: APP_NAME,
  platform: 'win32',
  arch: 'x64',
  out: path.resolve(__dirname, '..', 'dist-packager'),
  overwrite: true,
  prune: true,
  icon: path.resolve(__dirname, '..', 'build', 'icon.ico'),
  appBundleId: 'com.trimbin.app',
  appCategoryType: 'public.app-category.video',
  ignore: [
    /^\/frontend\/src/,
    /^\/frontend\/node_modules/,
    /^\/\.git/,
    /^\/docs/,
    /^\/release/,
    /^\/dist-packager/,
    /^\/scratch/,
  ],
};

async function bundleWindows() {
  console.log(`Packaging ${APP_NAME} v${APP_VERSION} for Windows (win32 x64)...`);

  try {
    const rootDir = path.resolve(__dirname, '..');
    const releaseDir = path.join(rootDir, 'release');
    fs.mkdirSync(releaseDir, { recursive: true });

    // Make sure icon exists
    const icoPath = path.join(rootDir, 'build', 'icon.ico');
    if (!fs.existsSync(icoPath)) {
      console.warn('Warning: icon.ico not found, packager will use default icon.');
    }

    const appPaths = await packager(PACKAGER_CONFIG);
    const appPath = appPaths[0];
    console.log(`Successfully packaged app at: ${appPath}`);

    // Ensure transcribe_helper.py is in resources/
    const resDir = path.join(appPath, 'resources');
    const helperSource = path.join(rootDir, 'transcribe_helper.py');
    if (fs.existsSync(resDir) && fs.existsSync(helperSource)) {
      fs.copyFileSync(helperSource, path.join(resDir, 'transcribe_helper.py'));
      console.log('Injected transcribe_helper.py into resources.');
    }

    // Zip into release/
    const zipPath = path.join(releaseDir, `${APP_NAME}-${APP_VERSION}-win-x64.zip`);
    if (fs.existsSync(zipPath)) {
      fs.unlinkSync(zipPath);
    }

    console.log(`Compressing to ${zipPath}...`);
    const parentDir = path.dirname(appPath);
    const folderName = path.basename(appPath);
    execSync(`cd "${parentDir}" && zip -r -q "${zipPath}" "${folderName}"`);

    console.log(`\n========================================`);
    console.log(`Windows build successfully generated!`);
    console.log(`Package: ${zipPath}`);
    console.log(`Uncompressed Folder: ${appPath}`);
    console.log(`========================================\n`);
  } catch (err) {
    console.error('Packaging for Windows failed:', err);
    process.exit(1);
  }
}

bundleWindows();
