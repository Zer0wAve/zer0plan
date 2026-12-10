const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');

const zer0direct = fs.readFileSync('ruleset/zer0direct.yaml', 'utf8');
assert(
    /^\s*-\s*['"]?\+\.wows-numbers\.com['"]?\s*$/m.test(zer0direct),
    'ruleset/zer0direct.yaml must include +.wows-numbers.com'
);

for (const file of ['mainline.js', 'mainline.min.js']) {
    for (const args of [
        { process: 'true', browse: 'tagss' },
        { process: 'true' },
        { process: 'false', browse: 'tagss', telegram: 'manual' },
        { browse: 'tagss' },
        {},
    ]) {
        const ctx = vm.createContext({ $arguments: args });
        vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
        const { rules } = ctx.main({
            proxies: [{ name: 'TAG-🇭🇰 香港 01丨1x HK', type: 'ss', server: 'example.com', port: 443 }],
        });
        assert.equal(
            rules.filter((r) => r.includes('wows-numbers.com')).length,
            0,
            `${file}: wows-numbers.com should live in zer0direct, not inline JS rules`
        );
        const idx = rules.indexOf('RULE-SET,zer0direct,DIRECT');
        assert(idx >= 0 && idx < rules.indexOf('RULE-SET,StaticResources,静态资源'), file);
    }
}
console.log('PASS: wows-numbers.com managed via zer0direct ruleset across all profiles');
