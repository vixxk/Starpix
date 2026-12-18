#!/usr/bin/env node
/**
 * One-command brand switcher between Starpix (com.starpix.app) and StatusPix (com.statuspix.app).
 * Usage:
 *   npm run brand:starpix
 *   npm run brand:statuspix
 */
const fs = require('fs');
const path = require('path');

const target = (process.argv[2] || '').trim().toLowerCase();
if (target !== 'starpix' && target !== 'statuspix') {
  console.error('Usage: node scripts/switch-brand.js <starpix|statuspix>');
  process.exit(1);
}

const ROOT = path.resolve(__dirname, '..');

const PRESETS = {
  starpix: {
    name: 'Starpix',
    slug: 'starpix',
    scheme: 'starpix',
    packageName: 'com.starpix.app',
    easOwner: 'sampletestingwork',
    easProjectId: '1588ccb8-05f3-4530-a49a-2dea4ce16fca',
    rootPkgName: 'starpix-root',
    backendPkgName: 'starpix-backend',
    adminPkgName: 'starpix-admin',
    mobilePkgName: 'starpix-mobile',
  },
  statuspix: {
    name: 'StatusPix',
    slug: 'statuspix',
    scheme: 'statuspix',
    packageName: 'com.statuspix.app',
    easOwner: 'vixxk',
    easProjectId: '2d1c027c-fd13-4bae-861b-b54f2dd25df1',
    rootPkgName: 'statuspix-root',
    backendPkgName: 'statuspix-backend',
    adminPkgName: 'statuspix-admin',
    mobilePkgName: 'statuspix-mobile',
  },
};

const cfg = PRESETS[target];
const other = PRESETS[target === 'starpix' ? 'statuspix' : 'starpix'];

function replaceFile(relPath, replacer) {
  const full = path.join(ROOT, relPath);
  if (!fs.existsSync(full)) return;
  const orig = fs.readFileSync(full, 'utf8');
  const next = replacer(orig);
  if (next !== orig) {
    fs.writeFileSync(full, next, 'utf8');
    console.log('Updated:', relPath);
  }
}

// 1. Central brand.js config files (switches all runtime JS/UI/i18n/backend/admin/website code)
replaceFile('backend/src/config/brand.js', (s) =>
  s.replace(/const DEFAULT_BRAND = '[^']+';/, `const DEFAULT_BRAND = '${target}';`)
);
replaceFile('mobile/src/constants/brand.js', (s) =>
  s.replace(/const ACTIVE_BRAND = '[^']+';/, `const ACTIVE_BRAND = '${target}';`)
);
replaceFile('admin/src/config/brand.js', (s) =>
  s.replace(/const ACTIVE_BRAND = '[^']+';/, `const ACTIVE_BRAND = '${target}';`)
);

// 2. Mobile Expo config (mobile/app.json & mobile/eas.json)
replaceFile('mobile/app.json', (s) => {
  const json = JSON.parse(s);
  json.expo.name = cfg.name;
  json.expo.slug = cfg.slug;
  json.expo.owner = cfg.easOwner;
  json.expo.scheme = cfg.scheme;
  if (json.expo.ios) json.expo.ios.bundleIdentifier = cfg.packageName;
  if (json.expo.android) json.expo.android.package = cfg.packageName;
  json.expo.extra = json.expo.extra || {};
  json.expo.extra.eas = { projectId: cfg.easProjectId };
  const serialized = JSON.stringify(json, null, 2) + '\n';
  return serialized
    .replace(new RegExp(`Allow ${other.name} to`, 'g'), `Allow ${cfg.name} to`)
    .replace(new RegExp(`${other.name} needs access`, 'g'), `${cfg.name} needs access`);
});

replaceFile('mobile/eas.json', (s) =>
  s.replace(/"EXPO_PUBLIC_APP_SCHEME":\s*"[^"]+"/g, `"EXPO_PUBLIC_APP_SCHEME": "${cfg.scheme}://"`)
);

// 3. Env files
for (const envFile of ['backend/.env', 'backend/.env.example']) {
  replaceFile(envFile, (s) =>
    s
      .replace(/^APP_BRAND=.*$/m, `APP_BRAND=${target}`)
      .replace(/^MOBILE_APP_SCHEME=.*$/m, `MOBILE_APP_SCHEME=${cfg.scheme}://`)
      .replace(/^GOOGLE_PLAY_PACKAGE_NAME=.*$/m, `GOOGLE_PLAY_PACKAGE_NAME=${cfg.packageName}`)
  );
}
for (const envFile of ['mobile/.env', 'mobile/.env.example']) {
  replaceFile(envFile, (s) =>
    s.replace(/^EXPO_PUBLIC_APP_SCHEME=.*$/m, `EXPO_PUBLIC_APP_SCHEME=${cfg.scheme}://`)
  );
}

// 4. Static HTML, CI, and package metadata
replaceFile('admin/index.html', (s) =>
  s
    .replace(/href="\/(starpix|statuspix)-logo\.png"/, `href="/${cfg.slug}-logo.png"`)
    .replace(/<title>(Starpix|StatusPix) Control Room \| Admin Portal<\/title>/, `<title>${cfg.name} Control Room | Admin Portal</title>`)
);
replaceFile('.github/workflows/backend-deploy.yml', (s) =>
  s.replace(/^name:\s*Deploy\s+(Starpix|StatusPix)\s+Backend/m, `name: Deploy ${cfg.name} Backend`)
);
replaceFile('package.json', (s) =>
  s
    .replace(/"name":\s*"(starpix|statuspix)-root"/, `"name": "${cfg.rootPkgName}"`)
    .replace(/"description":\s*"(Starpix|StatusPix) Full-Stack Monorepo Workspace"/, `"description": "${cfg.name} Full-Stack Monorepo Workspace"`)
);
replaceFile('backend/package.json', (s) =>
  s
    .replace(/"name":\s*"(starpix|statuspix)-backend"/, `"name": "${cfg.backendPkgName}"`)
    .replace(/"description":\s*"Backend API for (Starpix|StatusPix)/, `"description": "Backend API for ${cfg.name}`)
);
replaceFile('admin/package.json', (s) =>
  s.replace(/"name":\s*"(starpix|statuspix)-admin"/, `"name": "${cfg.adminPkgName}"`)
);
replaceFile('mobile/package.json', (s) =>
  s.replace(/"name":\s*"(starpix|statuspix)-mobile"/, `"name": "${cfg.mobilePkgName}"`)
);

console.log(`\nBrand switched cleanly to ${cfg.name} (${cfg.packageName}, EAS owner: ${cfg.easOwner}).`);

