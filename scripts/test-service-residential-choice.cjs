const assert = require('node:assert/strict');
const fs = require('node:fs');
const vm = require('node:vm');
const ur = 'UR-家宽-直连';
const tag = 'TAG-🇸🇬 新加坡 03丨1x SG';
for (const file of ['mainline.js', 'mainline.min.js']) {
    const code = fs.readFileSync(file, 'utf8');
    for (const browse of [undefined, 'tagss']) {
        const ctx = vm.createContext({ $arguments: { browse } });
        vm.runInContext(code, ctx);
        for (const withUr of [false, true]) {
            const output = ctx.main({ proxies: [tag, ...(withUr ? [ur] : [])].map(name => ({ name, type: 'ss', server: 'example.invalid', port: 443 })) });
            const groups = new Map(output['proxy-groups'].map(g => [g.name, g]));
            for (const [name, fallback] of [['谷歌服务', 'Google故障转移'], ['AI服务', 'AI故障转移']]) {
                assert.equal(groups.get(name).proxies[0], fallback);
                assert.equal(groups.get(name).proxies.includes('住宅代理'), Boolean(browse && withUr), `${file}: ${name} explicit choice`);
                assert.deepEqual([...groups.get(fallback).proxies], [tag]);
            }
            if (browse && withUr) {
                const names = [...groups.keys()];
                assert.deepEqual(names.slice(4, 7), ['谷歌服务', 'AI服务', '住宅代理']);
                assert.deepEqual([...groups.get('住宅代理').proxies], [ur]);
            }
        }
    }
}
console.log('PASS: residential is an explicit choice for personal Google and AI, never in automatic pools');
