import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import test from 'node:test';

test('firestore.rules enforces non-circular RBAC, atomic match_claims XP anti-tamper, PII isolation, and all 17 blueprint collections', () => {
  const rules = fs.readFileSync(path.resolve(process.cwd(), 'firestore.rules'), 'utf-8');
  const blueprint = JSON.parse(
    fs.readFileSync(path.resolve(process.cwd(), 'firebase-blueprint.json'), 'utf-8'),
  ) as { firestore: Record<string, unknown> };

  // 1. Global catch-all deny
  assert.match(rules, /match \/\{document=\*\*\} \{\s*allow read, write: if false;/);

  // 2. Email verified check for admin & write paths
  assert.match(rules, /email_verified == true/);

  // 3. Path ID & matchId validation helpers
  assert.match(rules, /function isValidId\(id\)/);
  assert.match(rules, /function isValidMatchId\(id\)/);

  // 4. Every collection path in blueprint has a match block in rules (17 collections including match_claims)
  const collections = Object.keys(blueprint.firestore).map((p) => p.split('/')[1]);
  assert.ok(collections.length >= 17, `Expected >= 17 blueprint collections, got ${collections.length}`);
  assert.ok(collections.includes('match_claims'));
  for (const col of collections) {
    assert.ok(rules.includes(`match /${col}/`), `Missing match block for ${col}`);
  }

  // 5. Non-circular tiered RBAC (Super Admin principal + delegated secondary admin/moderator)
  assert.match(rules, /function isSuperAdmin\(\)/);
  assert.match(rules, /request\.auth\.token\.email == 'franciscoupevo@gmail\.com'/);
  assert.match(rules, /function isActiveAdminRole\(roles\)/);
  assert.match(rules, /function isFullAdmin\(\)/);
  assert.match(rules, /function isModerator\(\)/);

  // 6. Admins registry writable ONLY by Super Admin with self-alteration block & super-admin spoof protection
  assert.match(
    rules,
    /match \/admins\/\{userId\}[\s\S]*?allow create, update:\s*if isValidId\(userId\)[\s\S]*?isSuperAdmin\(\)[\s\S]*?userId != request\.auth\.uid/,
  );
  assert.match(
    rules,
    /match \/admins\/\{userId\}[\s\S]*?allow delete:\s*if isValidId\(userId\)[\s\S]*?isSuperAdmin\(\)[\s\S]*?userId != request\.auth\.uid/,
  );
  assert.match(rules, /data\.email != 'franciscoupevo@gmail\.com'/);
  assert.match(rules, /data\.role in \['admin', 'moderator'\]/);

  // 7. No blanket allow list: if isSignedIn();
  assert.equal(/allow\s+list\s*:\s*if\s+isSignedIn\(\)\s*;/.test(rules), false);

  // 8. Private user PII list is full-admin-only
  assert.match(rules, /match \/users\/\{userId\}[\s\S]*?allow list:\s*if isFullAdmin\(\);/);

  // 9. Public profiles protect isBanned and require atomic /match_claims write for XP/wins/gamesPlayed progression
  assert.match(rules, /incoming\(\)\.isBanned == false/);
  assert.match(rules, /existing\(\)\.isBanned == false[\s\S]*?incoming\(\)\.isBanned == existing\(\)\.isBanned/);
  assert.match(rules, /function hasValidAttestedMatchProgression\(userId\)/);
  assert.match(rules, /existsAfter\(\/databases\/\$\(database\)\/documents\/match_claims\//);
  assert.match(rules, /getAfter\(\/databases\/\$\(database\)\/documents\/match_claims\//);
  assert.match(rules, /incoming\(\)\.lastAttestedMatchId != existing\(\)\.lastAttestedMatchId/);
  assert.match(rules, /incoming\(\)\.gamesPlayed == existing\(\)\.gamesPlayed \+ 1/);

  // 10. Match claims are single-use & immutable once written
  assert.match(rules, /match \/match_claims\/\{claimId\}[\s\S]*?allow update:\s*if false;[\s\S]*?allow delete:\s*if false;/);
  assert.match(rules, /data\.validatedScore is int && data\.validatedScore >= 0 && data\.validatedScore <= 10000/);
  assert.match(rules, /data\.validatedXp is int && data\.validatedXp >= 0 && data\.validatedXp <= 1800/);

  // 11. Matches, error logs, and admin audit logs are immutable once created
  assert.match(rules, /match \/matches\/\{matchId\}[\s\S]*?allow update:\s*if false;/);
  assert.match(rules, /match \/error_logs\/\{logId\}[\s\S]*?allow update:\s*if false;/);
  assert.match(rules, /match \/admin_logs\/\{logId\}[\s\S]*?allow update:\s*if false;[\s\S]*?allow delete:\s*if false;/);

  // 12. Private chats enforce participant & sender identity isolation
  assert.match(rules, /match \/private_chats\/\{messageId\}[\s\S]*?request\.auth\.uid in existing\(\)\.participants/);
  assert.match(rules, /incoming\(\)\.senderUid == request\.auth\.uid/);

  // 13. Notifications restrict read/update/delete to recipient or sender/admin
  assert.match(rules, /match \/notifications\/\{notifId\}[\s\S]*?existing\(\)\.toUid == request\.auth\.uid/);

  // 14. Moderation reports enforce open initial state and moderator resolution
  assert.match(rules, /match \/reports\/\{reportId\}[\s\S]*?incoming\(\)\.status == 'open'/);
  assert.match(rules, /match \/reports\/\{reportId\}[\s\S]*?isModerator\(\)[\s\S]*?existing\(\)\.status != 'resolved'/);

  // 15. Custom categories block unauthorized official pack creation
  assert.match(rules, /incoming\(\)\.isOfficial == false \|\| isModerator\(\)/);

  // 16. Global config & seasons restricted to full admins
  assert.match(rules, /match \/config\/\{configId\}[\s\S]*?allow create, update:[\s\S]*?isFullAdmin\(\)/);
  assert.match(rules, /match \/seasons\/\{seasonId\}[\s\S]*?allow create, update:[\s\S]*?isFullAdmin\(\)/);

  // 17. Mission claims & Ultra Update fields (7 Ultra themes, reducedMotion, personalRecords, titleId, achievementDates, roundsPreview)
  assert.ok(collections.includes('mission_claims'));
  assert.match(rules, /function hasValidMissionClaimProgression\(userId\)/);
  assert.match(rules, /match \/mission_claims\/\{claimId\}[\s\S]*?allow update:\s*if false;[\s\S]*?allow delete:\s*if false;/);
  assert.match(rules, /'cyber_neon'/);
  assert.match(rules, /'angola_edition'/);
  assert.match(rules, /'reducedMotion'/);
  assert.match(rules, /'personalRecords'/);
  assert.match(rules, /'titleId'/);
  assert.match(rules, /'roundsPreview'/);
  assert.match(rules, /'scopeTier'/);
  assert.match(rules, /'institution'/);
  assert.match(rules, /data\.roundsPreview is list && data\.roundsPreview\.size\(\) <= 15/);

  // 18. 5.0 World Class collections & rules: shop_claims, Ulevo Coins, RP Rating, club emblems, and knockout brackets
  assert.ok(collections.includes('shop_claims'));
  assert.match(rules, /function hasValidShopPurchaseProgression\(userId\)/);
  assert.match(rules, /match \/shop_claims\/\{claimId\}[\s\S]*?allow update:\s*if false;[\s\S]*?allow delete:\s*if false;/);
  assert.match(rules, /'coins'/);
  assert.match(rules, /'competitiveRating'/);
  assert.match(rules, /'bracketMatches'/);
  assert.match(rules, /'activeRoomCode'/);
  assert.match(rules, /'emblemGlyph'/);

  // 19. 6.0 Global Gaming Ecosystem security hardenings: reputation, 12 shop items, friendships, clubs & championships
  assert.match(rules, /'reputation'/);
  assert.match(rules, /'reputationDelta'/);
  assert.match(rules, /'shop_avatar_palanca_commander'/);
  assert.match(rules, /'shop_frame_global_emerald'/);
  assert.match(rules, /'shop_fx_championship_confetti'/);
  assert.match(rules, /'shop_title_kwanza_legend'/);
  assert.match(rules, /!\(existing\(\)\.status == 'blocked' && incoming\(\)\.status == 'accepted'\)/);
  assert.match(rules, /!\(existing\(\)\.status == 'pending' && incoming\(\)\.status == 'accepted' && request\.auth\.uid == existing\(\)\.requesterUid\)/);
  assert.match(rules, /incoming\(\)\.participantUids\.size\(\) <= existing\(\)\.maxParticipants/);
  assert.match(rules, /'stage'/);
  assert.match(rules, /'groupStandings'/);
  assert.match(rules, /'schedule'/);
  assert.match(rules, /'championHistory'/);
  assert.match(rules, /'captainUids'/);
  assert.match(rules, /'rivalClubIds'/);
  assert.match(rules, /'clubWars'/);
  assert.match(rules, /request\.auth\.uid in existing\(\)\.captainUids/);

  // 20. 6.10 TITAN Economy Security: block unlockedCosmetics mass-unlock & unverified achievement injection
  assert.match(rules, /incoming\(\)\.unlockedCosmetics\.hasAll\('unlockedCosmetics' in existing\(\) \? existing\(\)\.unlockedCosmetics : \[\]\)/);
  assert.match(rules, /incoming\(\)\.unlockedCosmetics\.size\(\) == \('unlockedCosmetics' in existing\(\) \? existing\(\)\.unlockedCosmetics\.size\(\) : 0\) \+ 1/);
  assert.match(rules, /!\(getAfter\(\/databases\/\$\(database\)\/documents\/shop_claims\/\$\(incoming\(\)\.lastShopClaimId\)\)\.data\.cosmeticId in \('unlockedCosmetics' in existing\(\) \? existing\(\)\.unlockedCosmetics : \[\]\)\)/);
  assert.match(rules, /'eco_collector' in incoming\(\)\.achievements/);
});

test('Firebase CLI deployment configuration exists and obsolete draft rules are removed', () => {
  const firebaseJsonPath = path.resolve(process.cwd(), 'firebase.json');
  const firebasercPath = path.resolve(process.cwd(), '.firebaserc');
  const draftPath = path.resolve(process.cwd(), 'DRAFT_firestore.rules');

  assert.equal(fs.existsSync(firebaseJsonPath), true);
  assert.equal(fs.existsSync(firebasercPath), true);
  assert.equal(fs.existsSync(draftPath), false, 'DRAFT_firestore.rules should be deleted');

  const firebaseJson = JSON.parse(fs.readFileSync(firebaseJsonPath, 'utf-8')) as {
    firestore?: { database?: string; rules?: string; indexes?: string };
  };
  assert.equal(firebaseJson.firestore?.rules, 'firestore.rules');
  assert.equal(firebaseJson.firestore?.indexes, 'firestore.indexes.json');
  assert.equal(firebaseJson.firestore?.database, 'ai-studio-2806d6dd-b9b8-4158-81b5-50a9b33dd8a5');

  const firebaserc = JSON.parse(fs.readFileSync(firebasercPath, 'utf-8')) as {
    projects?: { default?: string };
  };
  assert.equal(firebaserc.projects?.default, 'ai-studio-applet-webapp-cacfd');
});

test('firestore.indexes.json defines 2.0 composite indexes for leaderboards, provinces, DMs, notifications, and tournaments', () => {
  const idxRaw = fs.readFileSync(path.resolve(process.cwd(), 'firestore.indexes.json'), 'utf-8');
  const idxJson = JSON.parse(idxRaw) as {
    indexes: Array<{ collectionGroup: string; fields: Array<{ fieldPath: string }> }>;
  };
  const groups = new Set(idxJson.indexes.map((i) => i.collectionGroup));
  for (const required of ['public_profiles', 'matches', 'private_chats', 'notifications', 'tournaments']) {
    assert.ok(groups.has(required), `Missing index for collection ${required}`);
  }
  assert.ok(
    idxJson.indexes.some(
      (i) => i.collectionGroup === 'public_profiles' && i.fields.some((f) => f.fieldPath === 'province'),
    ),
  );
  assert.ok(
    idxJson.indexes.some(
      (i) => i.collectionGroup === 'public_profiles' && i.fields.some((f) => f.fieldPath === 'seasonXp'),
    ),
  );
  assert.ok(
    idxJson.indexes.some(
      (i) =>
        i.collectionGroup === 'public_profiles' &&
        i.fields.some((f) => f.fieldPath === 'country') &&
        i.fields.some((f) => f.fieldPath === 'province') &&
        i.fields.some((f) => f.fieldPath === 'xp'),
    ),
  );
  assert.ok(
    idxJson.indexes.length >= 21,
    `Expected >= 21 composite indexes for ULEVO 6.9, got ${idxJson.indexes.length}`,
  );
  for (const field of ['weeklyScore', 'monthlyScore', 'seasonXp']) {
    assert.ok(
      idxJson.indexes.some(
        (i) =>
          i.collectionGroup === 'public_profiles' &&
          i.fields.some((f) => f.fieldPath === 'country') &&
          i.fields.some((f) => f.fieldPath === 'province') &&
          i.fields.some((f) => f.fieldPath === field),
      ),
      `Missing country+province+${field} composite index`,
    );
  }
});
