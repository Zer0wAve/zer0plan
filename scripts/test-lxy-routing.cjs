const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const live = 'LXY-🇬🇧英国伦敦01|流媒体|0.1x';
const dead = 'LXY-🇺🇸美国高速01|CTCU|0.1x';
const rare = 'LXY-德国购物';
const tag = 'TAG-新加坡 fixture';
const grades = require('../src/lxy-health.json');
for (const file of ['mainline.js', 'mainline.min.js']) {
    const ctx = vm.createContext({ $arguments: { process: 'true', regex: 'true' } });
    vm.runInContext(fs.readFileSync(path.join(__dirname, '..', file), 'utf8'), ctx);
    const render = (names) => ctx.main({ proxies: names.map((name) => ({ name })) });
    const c = render([live, dead, rare, tag]);
    const members = (name, config = c) => Array.from(config['proxy-groups'].find((g) => g.name === name).proxies);
    const before = (rule, anchor) => {
        assert.ok(c.rules.includes(rule), `missing ${rule}`);
        assert.ok(c.rules.indexOf(rule) < c.rules.findIndex((r) => r.startsWith(anchor)), `priority ${rule}`);
    };
    before('DOMAIN-SUFFIX,gstatic.com,谷歌服务', 'RULE-SET,StaticResources,');
    before('DOMAIN-SUFFIX,googlevideo.com,Video', 'RULE-SET,StaticResources,');
    const expected = [live, rare, ...(grades[dead] === 'healthy' ? [dead] : [])]
        .sort((a, b) => Number(grades[a] === 'degraded') - Number(grades[b] === 'degraded'));
    for (const group of ['Video', 'Telegram']) {
        const actual = members(group);
        assert.deepEqual([...actual].sort(), [...expected].sort());
        assert.deepEqual(actual.map((n) => Number(grades[n] === 'degraded')), expected.map((n) => Number(grades[n] === 'degraded')));
    }
    assert.ok(members('手动选择').includes(rare));
    assert.ok(c.proxies.some((n) => n.name === dead));
    if (grades[dead] === 'healthy') {
        assert.ok(members('手动选择').includes(dead));
    } else {
        assert.ok(members('LXY待复测').includes(dead));
        assert.ok(!members('LXY待复测').includes(tag));
        for (const name of ['手动选择', '故障转移', '自动选择', '低倍率节点']) {
            assert.ok(!members(name).includes(dead), `${name} leaks dead node`);
        }
    }
    const unknown = 'LXY-🇯🇵日本未测';
    const ranked = render([unknown, live]);
    const order = members('故障转移', ranked);
    assert.ok(order.indexOf(live) < order.indexOf(unknown), 'observed healthy LXY must precede untested LXY');
    assert.deepEqual(members('Video', render([tag])), ['REJECT']);
    assert.deepEqual(members('Telegram', render([tag])), ['REJECT']);
}
console.log('LXY routing and asset-priority contracts passed');
