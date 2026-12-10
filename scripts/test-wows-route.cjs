const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const rule = 'DOMAIN-SUFFIX,wows-numbers.com,DIRECT';
for (const file of ['mainline.js', 'mainline.min.js']) {
    for (const [args, expected] of [
        [{ process: 'true', browse: 'tagss' }, true],
        [{ process: 'true' }, false],
        [{ process: 'false', browse: 'tagss', telegram: 'manual' }, true],
        [{ browse: 'tagss' }, true],
        [{}, false],
    ]) {
        const ctx = vm.createContext({ $arguments: args });
        vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
        const { rules } = ctx.main({ proxies: [{ name: 'TAG-🇭🇰 香港 01丨1x HK', type: 'ss', server: 'example.com', port: 443 }] });
        assert.equal(rules.filter((r) => r.includes('wows-numbers.com')).length, Number(expected), file);
        if (expected) {
            const index = rules.indexOf(rule);
            assert(index >= 0 && index < rules.indexOf('RULE-SET,StaticResources,静态资源'), file);
        }
    }
}
console.log('PASS: exact-host WoWS Numbers direct routing in Windows and Stash TagSS profiles only');
