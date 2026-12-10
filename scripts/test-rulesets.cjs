const assert = require('node:assert/strict');
const fs = require('node:fs');

function parseDomainPayload(filePath) {
    const raw = fs.readFileSync(filePath, 'utf8');
    const entries = [];
    for (const line of raw.split(/\r?\n/)) {
        const trimmed = line.trim();
        if (!trimmed || trimmed.startsWith('#') || trimmed === 'payload:') continue;
        const m = trimmed.match(/^-\s*['"]?([^'"]+)['"]?$/);
        assert(m, `${filePath}: invalid domain payload line: ${line}`);
        const entry = m[1].trim();
        assert(!entry.includes(','), `${filePath}: classical syntax not allowed in domain ruleset: ${entry}`);
        entries.push(entry);
    }
    return entries;
}

function checkNoDuplicatesOrRedundancy(filePath, entries) {
    const seen = new Set();
    for (const e of entries) {
        assert(!seen.has(e), `${filePath}: duplicate entry ${e}`);
        seen.add(e);
    }
    const wildcards = entries.filter((e) => e.startsWith('+.')).map((e) => e.slice(2));
    for (const e of entries) {
        const bare = e.startsWith('+.') ? e.slice(2) : e;
        for (const w of wildcards) {
            assert(
                !(bare !== w && bare.endsWith('.' + w)),
                `${filePath}: redundant entry ${e} is already covered by +.${w}`
            );
        }
    }
}

const directEntries = parseDomainPayload('ruleset/zer0direct.yaml');
const proxyEntries = parseDomainPayload('ruleset/zer0proxy.yaml');

checkNoDuplicatesOrRedundancy('ruleset/zer0direct.yaml', directEntries);
checkNoDuplicatesOrRedundancy('ruleset/zer0proxy.yaml', proxyEntries);

const directSet = new Set(directEntries);
for (const e of proxyEntries) {
    assert(!directSet.has(e), `conflict: ${e} exists in both zer0direct.yaml and zer0proxy.yaml`);
}

// Guard against re-introducing direct rules in iosextra.yaml that already live in zer0direct.yaml
const iosextra = fs.readFileSync('iosextra.yaml', 'utf8');
for (const line of iosextra.split(/\r?\n/)) {
    const m = line.trim().match(/^-\s*(DOMAIN|DOMAIN-SUFFIX),([^,]+),DIRECT$/);
    if (!m) continue;
    const [, kind, domain] = m;
    const exactMatch = directSet.has(domain) || directSet.has(`+.${domain}`);
    const wildcardMatch = directEntries.some(
        (e) => e.startsWith('+.') && (domain === e.slice(2) || domain.endsWith('.' + e.slice(2)))
    );
    assert(
        !exactMatch && !wildcardMatch,
        `iosextra.yaml: ${kind},${domain},DIRECT duplicates ruleset/zer0direct.yaml`
    );
}

console.log(
    `PASS: ruleset hygiene verified (zer0direct=${directEntries.length}, zer0proxy=${proxyEntries.length}, no duplicates/redundancy/conflicts)`
);
