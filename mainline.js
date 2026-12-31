/*!
powerfullz 的 Substore 订阅转换脚本
https://github.com/powerfullz/override-rules

支持的传入参数：
- grouptype: 地区代理组类型（0=select 手动选择, 1=url-test 自动测速, 2=load-balance 负载均衡，默认 0）
  - 向后兼容：若未传 grouptype 但传了 loadbalance，则 loadbalance=true 映射为 grouptype=2，loadbalance=false 映射为 grouptype=1
- landing: auto-detected from nodes with `dialer-proxy` field; no user parameter needed
- ipv6: 启用 IPv6 支持（默认 false）
- tun: 启用 TUN 模式（默认 false）
- full: 输出完整配置（适合纯内核启动，默认 false）
- keepalive: 启用 tcp-keep-alive（默认 false）
- fakeip: DNS 使用 FakeIP 模式（默认 true；传 false 时为 RedirHost）
- threshold: 地区节点数量小于该值时不显示分组 (默认 0)
- regex: 仅保留前置代理兼容行为；地区组与低倍率组显式枚举，避免吸入 TagSS 或已知死点。
- process: 加入桌面端 PROCESS-NAME 直连规则（默认 false；iOS Stash 保持关闭）
- telegram: 传 manual 时 Telegram 组纳入「实验性」低倍率节点并置顶（手机在 Telegram 内看视频省流量；默认排除）

源码已迁移至 `src/*.ts`。
*/
"use strict";
(() => {
  var __getOwnPropNames = Object.getOwnPropertyNames;
  var __esm = (fn, res, err) => function __init() {
    if (err) throw err[0];
    try {
      return fn && (res = (0, fn[__getOwnPropNames(fn)[0]])(fn = 0)), res;
    } catch (e) {
      throw err = [e], e;
    }
  };
  var __commonJS = (cb, mod) => function __require() {
    try {
      return mod || (0, cb[__getOwnPropNames(cb)[0]])((mod = { exports: {} }).exports, mod), mod.exports;
    } catch (e) {
      throw mod = 0, e;
    }
  };

  // src/utils.ts
  function parseBool(value, defaultValue = false) {
    if (typeof value === "undefined") return defaultValue;
    if (typeof value === "boolean") return value;
    if (typeof value === "string") {
      return value.toLowerCase() === "true" || value === "1";
    }
    return false;
  }
  function parseNumber(value, defaultValue = 0) {
    if (value === null || typeof value === "undefined") {
      return defaultValue;
    }
    const num = parseInt(String(value), 10);
    return Number.isNaN(num) ? defaultValue : num;
  }
  function buildList(...elements) {
    return elements.flat().filter(Boolean);
  }
  function createCaseInsensitiveNodeMatcher(source) {
    return {
      source,
      regex: new RegExp(source, "i"),
      pattern: `(?i)${source}`
    };
  }
  function isNotNull(v) {
    return v !== null;
  }
  var init_utils = __esm({
    "src/utils.ts"() {
      "use strict";
    }
  });

  // src/constants.ts
  var NODE_SUFFIX, CDN_URL, SPEEDTEST_URL, REJECT_TARGET, LOW_COST_NODE_MATCHER, TAGSS_NODE_PREFIX, URNETWORK_NODE_PREFIX, TAGSS_MEASURED_ORDER, TAGSS_EXCLUDED_NODES, TAGSS_BROWSE_EXCLUDED_NODES, TAGSS_BROWSE_MEASURED_ORDER, TAGSS_BROWSE_BACKUP_MAX, TAGSS_BROWSE_BACKUP_PREFERRED, DOWNLOAD_HOSTS, PROXY_GROUPS, countriesMeta;
  var init_constants = __esm({
    "src/constants.ts"() {
      "use strict";
      init_utils();
      NODE_SUFFIX = "节点";
      CDN_URL = "https://cdn.jsdelivr.net";
      SPEEDTEST_URL = "https://cp.cloudflare.com";
      REJECT_TARGET = "REJECT";
      LOW_COST_NODE_MATCHER = createCaseInsensitiveNodeMatcher(
        String.raw`0\.[0-5]|低倍率|省流|实验性`
      );
      TAGSS_NODE_PREFIX = "TAG-";
      URNETWORK_NODE_PREFIX = "UR-";
      TAGSS_MEASURED_ORDER = [
        // 2026-12-03 隔离实测（每节点 3 轮 generate_204 + notebooklm 干净度）：
        // 新加坡 03/02/01 全通且最低延迟（315/364/564ms，SG 出口，notebooklm 301 正常）
        "TAG-🇸🇬 新加坡 03丨1x SG",
        "TAG-🇸🇬 新加坡 02丨1x SG",
        "TAG-🇸🇬 新加坡 01丨1x SG",
        // 美国：洛杉矶 04 最稳（827ms，3/3，notebooklm 3/3），03/05/06、盐湖城次之
        "TAG-🇺🇸 美国-洛杉矶 04丨1x US",
        "TAG-🇺🇸 美国-洛杉矶 03丨1x US",
        "TAG-🇺🇸 美国-洛杉矶 05丨1x US",
        "TAG-🇺🇸 美国-洛杉矶 06丨1x US",
        "TAG-🇺🇸 美国-盐湖城丨1x US",
        // 英国 1x（846ms，3/3）
        "TAG-🇬🇧 英国丨1x GB",
        // 法国 1x（867ms，3/3）
        "TAG-🇫🇷 法国 01丨1x FR",
        "TAG-🇫🇷 法国 02丨1x FR",
        // 其余美国 1x（3/3，900–1600ms）
        "TAG-🇺🇸 美国-休斯顿丨1x US",
        "TAG-🇺🇸 美国-凤凰城丨1x US",
        "TAG-🇺🇸 美国-拉斯维加斯丨1x US",
        "TAG-🇺🇸 美国-费城丨1x US",
        "TAG-🇺🇸 美国-迈阿密丨1x US",
        "TAG-🇺🇸 美国-纽约 03丨1x US",
        "TAG-🇺🇸 美国-纽约 01丨1x US",
        "TAG-🇺🇸 美国-洛杉矶 01丨1x US",
        // 加拿大 1x（2053ms，3/3，延迟最高放最后）
        "TAG-🇨🇦 加拿大-家宽 02丨1x CA"
      ];
      TAGSS_EXCLUDED_NODES = [
        // 出口 IP 落在 185.220.239.x（已知 Tor 出口段），登 Google 账号易触发风控
        "TAG-🇯🇵 日本 01丨1x JP",
        "TAG-🇯🇵 日本 02丨1x JP",
        "TAG-🇯🇵 日本 03丨1x JP",
        // notebooklm 3/3 返回 location=unsupported（Google 判定地区不受支持）
        "TAG-🇩🇪 德国丨1x DE",
        // 实验节点：不稳定，不进自动池
        "TAG-🇺🇸 美国-实验节点丨1x US"
      ];
      TAGSS_BROWSE_EXCLUDED_NODES = [
        "TAG-🇩🇪 德国丨1x DE",
        "TAG-🇺🇸 美国-实验节点丨1x US"
      ];
      TAGSS_BROWSE_MEASURED_ORDER = [
        "TAG-🇭🇰 香港家宽 01丨1x HK",
        "TAG-🇸🇬 新加坡 03丨1x SG",
        "TAG-🇸🇬 新加坡 02丨1x SG",
        "TAG-🇸🇬 新加坡 01丨1x SG",
        "TAG-🇹🇼 台湾 03丨1x TW",
        "TAG-🇹🇼 台湾 02丨1x TW",
        "TAG-🇹🇼 台湾 01丨1x TW",
        "TAG-🇭🇰 香港 03丨1x HK",
        "TAG-🇭🇰 香港家宽 03丨1x HK",
        "TAG-🇭🇰 香港家宽 02丨1x HK",
        // 日本 03/02/01：2026-12-28 隔离实测 4/4（apple/example ~415–509ms），仅用于普通浏览；
        // AI/Google 仍由 TAGSS_EXCLUDED_NODES 严格排除。
        "TAG-🇯🇵 日本 03丨1x JP",
        "TAG-🇯🇵 日本 02丨1x JP",
        "TAG-🇯🇵 日本 01丨1x JP",
        // 美国热门节点：按 2026-12-28 隔离实测成功率与首字节延迟排序（LA03 4/4 ~760ms、NY01/02 4/4 ~1.1s、
        // LA02 2/4、LA01 1/4、费城 0/4 排在 TAG 队尾，fallback 会在异常时自动跳过）。
        "TAG-🇺🇸 美国-洛杉矶 03丨1x US",
        "TAG-🇺🇸 美国-纽约 01丨1x US",
        "TAG-🇺🇸 美国-纽约 02丨1x US",
        "TAG-🇺🇸 美国-洛杉矶 02丨1x US",
        "TAG-🇺🇸 美国-洛杉矶 01丨1x US",
        "TAG-🇺🇸 美国-费城丨1x US"
      ];
      TAGSS_BROWSE_BACKUP_MAX = 6;
      TAGSS_BROWSE_BACKUP_PREFERRED = [
        "LXY-🇸🇬新加坡高速02|BGP|CTCUCM",
        "LXY-🇸🇬新加坡高速03|BGP|CTCUCM",
        "LXY-🇯🇵日本专线02|BGP|流媒体",
        "LXY-🇯🇵日本高速02|BGP|CUCM",
        "LXY-🇯🇵日本高速03|BGP|CUCM",
        "LXY-🇯🇵日本高速05|BGP|CUCM",
        "LXY-🇯🇵日本专线03|BGP|流媒体",
        "LXY-🇸🇬新加坡高速04|BGP|CTCUCM",
        "LXY-🇸🇬新加坡高速05|BGP|CTCUCM",
        "LXY-🇯🇵日本高速01|BGP|CUCM"
      ];
      DOWNLOAD_HOSTS = [
        // GitHub：release 资源 / LFS / tarball（网页浏览仍走 GEOSITE,github）
        "objects.githubusercontent.com",
        "release-assets.githubusercontent.com",
        "codeload.github.com",
        // HuggingFace：模型文件 CDN 与 Xet 传输（huggingface.co 主页不收）
        "cdn-lfs.huggingface.co",
        "cdn-lfs-us-1.huggingface.co",
        "cdn-lfs-eu-1.huggingface.co",
        "cdn-lfs.hf.co",
        "cas-bridge.xethub.hf.co",
        "transfer.xethub.hf.co",
        // 包与镜像：pypi 文件主机、ollama 的 blob 仓库
        "files.pythonhosted.org",
        "registry.ollama.ai"
      ];
      PROXY_GROUPS = {
        SELECT: "选择代理",
        MANUAL: "手动选择",
        AUTO: "自动选择",
        FALLBACK: "故障转移",
        AI_SERVICE: "AI服务",
        AI_FALLBACK: "AI故障转移",
        TELEGRAM: "Telegram",
        FRONT_PROXY: "前置代理",
        LANDING: "落地节点",
        STATIC_RESOURCES: "静态资源",
        GOOGLE: "谷歌服务",
        GOOGLE_FALLBACK: "Google故障转移",
        MICROSOFT: "微软服务",
        BILIBILI: "哔哩哔哩",
        XBOX: "Xbox",
        GITHUB: "Github",
        VIDEO: "Video",
        LOW_COST: "低倍率节点",
        // tagss 专线手选组：给「偶尔切到指定地区购物」用（日本/韩国/港台/澳新/东南亚/欧洲
        // 等小众地区都在这里），不进任何自动池，避免误耗 250G 专线流量。
        TAGSS_SELECT: "tagss专线",
        TAGSS_HIGH_RATE: "tagss高倍率",
        // URnetwork 住宅代理手选组（select，无健康检查）：只手动选，不进任何自动池。
        URNETWORK_SELECT: "住宅代理",
        // 链式 UR 节点的首跳（select）：UR 出口节点的 dialer-proxy 指向它。
        URNETWORK_ENTRY: "住宅入口",
        // 浏览缺省自动组（fallback，纯 tagss）：`browse=tagss` 的产品把它放在 选择代理 首位，
        // 让未命中规则的网页默认吃 tagss 而不是良云。手选仍走 `tagss专线`。
        TAGSS_BROWSE: "tagss浏览",
        // 批量下载专用（fallback，纯 LXY）：只给明确的下载主机与下载进程用，不进浏览缺省。
        DOWNLOAD: "下载专用",
        BKUP: "bkup",
        EHENTAI: "E-Hentai",
        AD_BLOCK: "广告拦截",
        GLOBAL: "GLOBAL",
        FINAL: "Final"
      };
      countriesMeta = {
        香港: {
          weight: 10,
          pattern: "香港|港|\\b(?:HK|hk)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Hong Kong|HongKong|hongkong|HONG KONG|HONGKONG|深港|HKG|九龙|Kowloon|新界|沙田|荃湾|葵涌|🇭🇰",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Hong_Kong.png`
        },
        澳门: {
          pattern: "澳门|\\b(?:MO|mo)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Macau|🇲🇴",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Macao.png`
        },
        台湾: {
          weight: 20,
          pattern: "台|新北|彰化|\\b(?:TW|tw)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Taiwan|TAIWAN|TWN|TPE|ROC|🇹🇼|🇼🇸",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Taiwan.png`
        },
        新加坡: {
          weight: 30,
          pattern: "新加坡|坡|狮城|\\b(?:SG|sg)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Singapore|SINGAPORE|SIN|🇸🇬",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Singapore.png`
        },
        日本: {
          weight: 40,
          pattern: "日本|川日|东京|大阪|泉日|埼玉|沪日|深日|\\b(?:JP|jp)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Japan|JAPAN|JPN|NRT|HND|KIX|TYO|OSA|关西|Kansai|KANSAI|🇯🇵",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Japan.png`
        },
        韩国: {
          weight: 45,
          pattern: "韩国|韩|韓|春川|Chuncheon|首尔|\\b(?:KR|kr)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Korea|KOREA|KOR|ICN|🇰🇷",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Korea.png`
        },
        美国: {
          weight: 50,
          pattern: "美国|美|波特兰|达拉斯|俄勒冈|凤凰城|费利蒙|硅谷|拉斯维加斯|洛杉矶|圣何塞|圣克拉拉|西雅图|芝加哥|纽约|亚特兰大|迈阿密|华盛顿|\\b(?:US|us)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|United States|UnitedStates|UNITED STATES|USA|America|AMERICA|JFK|EWR|IAD|ATL|ORD|MIA|NYC|LAX|SFO|SEA|DFW|SJC|🇺🇸",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/United_States.png`,
          excludePattern: "美属|亚美尼亚|圣多美|普林西比"
        },
        加拿大: {
          weight: 55,
          pattern: "加拿大|渥太华|温哥华|卡尔加里|蒙特利尔|Montreal|\\b(?:CA|ca)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Canada|CANADA|CAN|YVR|YYZ|YUL|🇨🇦",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Canada.png`
        },
        英国: {
          weight: 60,
          pattern: "英国|伦敦|曼彻斯特|Manchester|\\b(?:UK|uk)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Britain|United Kingdom|UNITED KINGDOM|England|GBR|LHR|MAN|🇬🇧",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/United_Kingdom.png`
        },
        澳大利亚: {
          pattern: "澳洲|澳大利亚|\\b(?:AU|au)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Australia|🇦🇺",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Australia.png`
        },
        德国: {
          weight: 70,
          pattern: "德国|德|柏林|法兰克福|慕尼黑|Munich|\\b(?:DE|de)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Germany|GERMANY|DEU|MUC|🇩🇪",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Germany.png`,
          excludePattern: "瓜德罗普"
        },
        法国: {
          weight: 80,
          pattern: "法国|法|巴黎|马赛|Marseille|\\b(?:FR|fr)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|France|FRANCE|FRA|CDG|MRS|🇫🇷",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/France.png`,
          excludePattern: "法属|布基纳法索|法罗"
        },
        俄罗斯: {
          pattern: "俄罗斯|俄|\\b(?:RU|ru)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Russia|🇷🇺",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Russia.png`,
          excludePattern: "埃塞俄比亚|白俄罗斯"
        },
        泰国: {
          pattern: "泰国|泰|\\b(?:TH|th)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Thailand|🇹🇭",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Thailand.png`,
          excludePattern: "巴泰"
        },
        印度: {
          pattern: "印度|\\b(?:IN|in)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|India|🇮🇳",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/India.png`,
          excludePattern: "印度洋"
        },
        马来西亚: {
          pattern: "马来西亚|马来|\\b(?:MY|my)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Malaysia|🇲🇾",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Malaysia.png`
        },
        阿根廷: {
          pattern: "阿根廷|布宜诺斯艾利斯|\\b(?:AR|ar)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Argentina|EZE|🇦🇷",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Argentina.png`
        },
        芬兰: {
          pattern: "芬兰|赫尔辛基|\\b(?:FI|fi)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Finland|HEL|🇫🇮",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Finland.png`
        },
        埃及: {
          pattern: "埃及|开罗|\\b(?:EG|eg)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Egypt|CAI|🇪🇬",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Egypt.png`
        },
        菲律宾: {
          pattern: "菲律宾|马尼拉|\\b(?:PH|ph)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Philippines|MNL|🇵🇭",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Philippines.png`
        },
        土耳其: {
          pattern: "土耳其|伊斯坦布尔|\\b(?:TR|tr)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Turkey|Türkiye|IST|🇹🇷",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Turkey.png`
        },
        乌克兰: {
          pattern: "乌克兰|基辅|\\b(?:UA|ua)(?:[-_ ]?\\d+(?:[-_ ]?[A-Za-z]{2,})?)?\\b|Ukraine|KBP|🇺🇦",
          icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Ukraine.png`
        }
      };
    }
  });

  // src/args.ts
  function parseGroupType(args) {
    if (parseBool(args.loadbalance)) return 2;
    const raw = parseNumber(args.grouptype, 1);
    if (raw === 0 || raw === 1 || raw === 2) return raw;
    return 1;
  }
  function buildFeatureFlags(args) {
    return {
      groupType: parseGroupType(args),
      ipv6Enabled: parseBool(args.ipv6),
      fullConfig: parseBool(args.full),
      keepAliveEnabled: parseBool(args.keepalive),
      fakeIPEnabled: parseBool(args.fakeip, true),
      regexFilter: parseBool(args.regex),
      tunEnabled: parseBool(args.tun),
      processRulesEnabled: parseBool(args.process),
      telegramManual: String(args.telegram ?? "").toLowerCase() === "manual",
      // 浏览缺省开关：只有显式 `browse=tagss` 才改，默认保持原状（WSL/NAS/公开订阅不受影响）。
      browseTagss: String(args.browse ?? "").toLowerCase() === "tagss",
      // `GLOBAL` 兜底组开关：默认生成（mihomo/Sparkle 惯例）。传 `global=false` 时不生成——
      // Stash 的 `include-all` 会把所有顶层节点吸进 GLOBAL，而 Stash 的 dialer-proxy 环路
      // 检测会把「上游组 → 节点 → GLOBAL → 含该节点的组」判成环（2026-12-19 Stash 实测报
      // 「loop is detected in dialer-proxy」）。GLOBAL 不被任何规则/组引用，Stash 端去掉无损。
      includeGlobal: parseBool(args.global, true),
      countryThreshold: parseNumber(args.threshold, 2)
    };
  }
  var init_args = __esm({
    "src/args.ts"() {
      "use strict";
      init_utils();
    }
  });

  // src/lxy-health.json
  var lxy_health_default;
  var init_lxy_health = __esm({
    "src/lxy-health.json"() {
      lxy_health_default = {
        "LXY-🇨🇳台湾专线01|BGP|流媒体": "quarantined",
        "LXY-🇬🇧英国伦敦01|CTCU|0.1x": "quarantined",
        "LXY-🇬🇧英国伦敦01|流媒体|0.1x": "healthy",
        "LXY-🇬🇧英国伦敦02|CTCU|0.1x": "healthy",
        "LXY-🇬🇧英国伦敦02|流媒体|0.1x": "healthy",
        "LXY-🇭🇰香港专线01|BGP|住宅IP": "quarantined",
        "LXY-🇭🇰香港专线02|BGP|住宅IP": "quarantined",
        "LXY-🇭🇰香港专线03|BGP|住宅IP": "quarantined",
        "LXY-🇭🇰香港专线04|BGP|住宅IP": "quarantined",
        "LXY-🇭🇰香港专线05|BGP|住宅IP": "quarantined",
        "LXY-🇭🇰香港高速01|BGP|CMCU": "quarantined",
        "LXY-🇭🇰香港高速02|BGP|CMCU": "quarantined",
        "LXY-🇭🇰香港高速03|BGP|CMCU": "healthy",
        "LXY-🇭🇰香港高速04|BGP|CMCU": "healthy",
        "LXY-🇭🇰香港高速05|BGP|CMCU": "healthy",
        "LXY-🇯🇵日本专线02|BGP|流媒体": "degraded",
        "LXY-🇯🇵日本专线03|BGP|流媒体": "degraded",
        "LXY-🇯🇵日本专线04|BGP|流媒体": "healthy",
        "LXY-🇯🇵日本高速01|BGP|CUCM": "healthy",
        "LXY-🇯🇵日本高速01|CTCU|0.5x": "degraded",
        "LXY-🇯🇵日本高速02|BGP|CUCM": "healthy",
        "LXY-🇯🇵日本高速02|CTCU|0.5x": "degraded",
        "LXY-🇯🇵日本高速03|BGP|CUCM": "healthy",
        "LXY-🇯🇵日本高速04|BGP|CUCM": "healthy",
        "LXY-🇯🇵日本高速05|BGP|CUCM": "healthy",
        "LXY-🇯🇵日本高速06|BGP|CTCU": "degraded",
        "LXY-🇯🇵日本高速07|BGP|CTCU": "degraded",
        "LXY-🇯🇵日本高速08|BGP|CTCU": "quarantined",
        "LXY-🇯🇵日本高速09|BGP|CTCU": "quarantined",
        "LXY-🇸🇬新加坡专线02|BGP|流媒体": "quarantined",
        "LXY-🇸🇬新加坡专线03|BGP|流媒体": "quarantined",
        "LXY-🇸🇬新加坡专线04|BGP|流媒体": "quarantined",
        "LXY-🇸🇬新加坡高速01|BGP|CTCUCM": "degraded",
        "LXY-🇸🇬新加坡高速02|BGP|CTCUCM": "healthy",
        "LXY-🇸🇬新加坡高速03|BGP|CTCUCM": "healthy",
        "LXY-🇸🇬新加坡高速04|BGP|CTCUCM": "healthy",
        "LXY-🇸🇬新加坡高速05|BGP|CTCUCM": "healthy",
        "LXY-🇸🇬新加坡高速06|BGP|CTCU": "quarantined",
        "LXY-🇸🇬新加坡高速07|BGP|CTCU": "quarantined",
        "LXY-🇸🇬新加坡高速08|BGP|CTCU": "quarantined",
        "LXY-🇺🇸美国01|流媒体|0.1x": "healthy",
        "LXY-🇺🇸美国02|流媒体|0.1x": "healthy",
        "LXY-🇺🇸美国03|流媒体|0.1x": "healthy",
        "LXY-🇺🇸美国04|流媒体|0.1x": "healthy",
        "LXY-🇺🇸美国05|流媒体|0.1x": "healthy",
        "LXY-🇺🇸美国洛杉矶01|流媒体|0.01x": "healthy",
        "LXY-🇺🇸美国洛杉矶02|流媒体|0.01x": "healthy",
        "LXY-🇺🇸美国高速01|CTCU|0.1x": "quarantined",
        "LXY-🇺🇸美国高速02|CTCU|0.1x": "quarantined",
        "LXY-🇺🇸美国高速03|CTCU|0.1x": "quarantined",
        "LXY-🇺🇸美国高速04|CTCU|0.1x": "quarantined",
        "LXY-🇺🇸美国高速05|CTCU|0.1x": "quarantined"
      };
    }
  });

  // src/node_policy.ts
  function isDisabledNode(name) {
    return DISABLED_NODES.includes(name);
  }
  function isUnreachableNode(name) {
    return Boolean(name && UNREACHABLE_SET.has(name.trim()));
  }
  function isAiGoogleExcludedNode(name) {
    return Boolean(name && EXCLUDED_SET.has(name.trim()));
  }
  var DISABLED_NODES, AI_GOOGLE_EXCLUDED_NODES, GEOIP_CN_CONFIRMED_NODES, AI_GOOGLE_SYMPTOM_PRECAUTION_NODES, AI_GOOGLE_PREFERRED_NODES, AI_GOOGLE_PREFERRED_NODE_NAMES, UNREACHABLE_NODES, UNREACHABLE_SET, EXCLUDED_SET;
  var init_node_policy = __esm({
    "src/node_policy.ts"() {
      "use strict";
      DISABLED_NODES = [
        "LXY-🇸🇬新加坡专线01|BGP|流媒体",
        "TAG-🇭🇰 香港 01丨1x HK",
        "TAG-🇭🇰 香港 02丨1x HK"
      ];
      AI_GOOGLE_EXCLUDED_NODES = [
        {
          name: "LXY-🇺🇸美国01|流媒体|0.1x",
          risk: "geoip-cn-confirmed",
          evidence: "2026-11-27 aicode.googleapis.com 返回 LOCATION_NOT_ELIGIBLE + Detected location: CN；mihomo 实际链路命中本节点"
        },
        {
          name: "LXY-🇺🇸美国洛杉矶01|流媒体|0.01x",
          risk: "geoip-cn-confirmed",
          evidence: "2026-11-27 AI故障转移 落到本节点后 aicode 复现 Detected location: CN（路由/日志关联）"
        },
        // 以下 8 个只有产品侧旁证：notebooklm location=unsupported、searchdomaincheck
        // 跳 hkredirect（或 000）、超时。没有 CN 判定，按 precaution 排除。
        {
          name: "LXY-🇺🇸美国洛杉矶02|流媒体|0.01x",
          risk: "ai-google-symptom-precaution",
          evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect/000"
        },
        {
          name: "LXY-🇺🇸美国02|流媒体|0.1x",
          risk: "ai-google-symptom-precaution",
          evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect"
        },
        {
          name: "LXY-🇺🇸美国03|流媒体|0.1x",
          risk: "ai-google-symptom-precaution",
          evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect"
        },
        {
          name: "LXY-🇺🇸美国04|流媒体|0.1x",
          risk: "ai-google-symptom-precaution",
          evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect"
        },
        {
          name: "LXY-🇺🇸美国05|流媒体|0.1x",
          risk: "ai-google-symptom-precaution",
          evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect"
        },
        {
          name: "LXY-🇸🇬新加坡高速02|BGP|CTCUCM",
          risk: "ai-google-symptom-precaution",
          evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect/超时"
        },
        {
          name: "LXY-🇸🇬新加坡高速04|BGP|CTCUCM",
          risk: "ai-google-symptom-precaution",
          evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect/超时"
        },
        {
          name: "LXY-🇬🇧英国伦敦01|流媒体|0.1x",
          risk: "ai-google-symptom-precaution",
          evidence: "notebooklm location=unsupported；searchdomaincheck hkredirect/000"
        },
        {
          name: "LXY-🇯🇵日本专线01|BGP|流媒体",
          risk: "ai-google-symptom-precaution",
          evidence: "2026-12-01 11:41Z AI故障转移 落到本节点后 agy-cli/gemini-4-neon (aicode/daily-cloudcode-pa) 复现 FAILED_PRECONDITION (400): User location is not supported for the API use"
        }
      ];
      GEOIP_CN_CONFIRMED_NODES = AI_GOOGLE_EXCLUDED_NODES.filter(
        (node) => node.risk === "geoip-cn-confirmed"
      ).map((node) => node.name);
      AI_GOOGLE_SYMPTOM_PRECAUTION_NODES = AI_GOOGLE_EXCLUDED_NODES.filter((node) => node.risk === "ai-google-symptom-precaution").map(
        (node) => node.name
      );
      AI_GOOGLE_PREFERRED_NODES = [
        {
          name: "LXY-🇯🇵日本高速02|BGP|CUCM",
          verification: "anonymous-web-probe-only",
          evidence: "2026-12-22 当前隔离多目标实测（父任务提供）：google generate_204 204、notebooklm 301→notebook.google.com、searchdomaincheck 200=.google.com；未验证真实模型出文"
        },
        {
          name: "LXY-🇯🇵日本高速03|BGP|CUCM",
          verification: "anonymous-web-probe-only",
          evidence: "2026-12-22 当前隔离多目标实测（父任务提供）：google generate_204 204、notebooklm 301→notebook.google.com、searchdomaincheck 200=.google.com；未验证真实模型出文"
        },
        {
          name: "LXY-🇯🇵日本高速05|BGP|CUCM",
          verification: "anonymous-web-probe-only",
          evidence: "2026-12-22 当前隔离多目标实测（父任务提供）：google generate_204 204、notebooklm 301→notebook.google.com、searchdomaincheck 200=.google.com；未验证真实模型出文"
        }
      ];
      AI_GOOGLE_PREFERRED_NODE_NAMES = AI_GOOGLE_PREFERRED_NODES.map(
        (node) => node.name
      );
      UNREACHABLE_NODES = [
        // cfyes.7770006.xyz（国内 DNS → 104.29.111.88，全端口不通）
        // 2026-12-03 复测：本批已由 proxy-server-nameserver-policy 救回 02/07（移出本名单），
        // 01/06 仍不稳定（真实请求 6/9），08/09 仍 0/9 —— 只移出两轮复测均 ≥8/9 的。
        "LXY-🇯🇵日本高速01|CTCU|0.5x",
        "LXY-🇯🇵日本高速06|BGP|CTCU",
        "LXY-🇯🇵日本高速08|BGP|CTCU",
        "LXY-🇯🇵日本高速09|BGP|CTCU",
        // cfyes.777078.xyz（同上）
        "LXY-🇺🇸美国高速01|CTCU|0.1x",
        "LXY-🇺🇸美国高速02|CTCU|0.1x",
        "LXY-🇺🇸美国高速03|CTCU|0.1x",
        "LXY-🇺🇸美国高速04|CTCU|0.1x",
        "LXY-🇺🇸美国高速05|CTCU|0.1x",
        "LXY-🇬🇧英国伦敦01|CTCU|0.1x",
        // cfyes.7770008.xyz（同上）
        "LXY-🇸🇬新加坡高速06|BGP|CTCU",
        "LXY-🇸🇬新加坡高速07|BGP|CTCU",
        "LXY-🇸🇬新加坡高速08|BGP|CTCU",
        // 香港住宅 IP 专线：aws-linkhy1..5 全部 TCP 不通（与 DNS 无关，直连即超时）
        "LXY-🇭🇰香港专线01|BGP|住宅IP",
        "LXY-🇭🇰香港专线02|BGP|住宅IP",
        "LXY-🇭🇰香港专线03|BGP|住宅IP",
        "LXY-🇭🇰香港专线04|BGP|住宅IP",
        "LXY-🇭🇰香港专线05|BGP|住宅IP",
        // 香港高速 01/02（aws-link1/2）
        "LXY-🇭🇰香港高速01|BGP|CMCU",
        "LXY-🇭🇰香港高速02|BGP|CMCU",
        // 日本高速04（aws-link20）、台湾专线01
        "LXY-🇯🇵日本高速04|BGP|CUCM",
        "LXY-🇨🇳台湾专线01|BGP|流媒体"
      ];
      UNREACHABLE_SET = new Set(UNREACHABLE_NODES.map((name) => name.trim()));
      EXCLUDED_SET = new Set(AI_GOOGLE_EXCLUDED_NODES.map((node) => node.name.trim()));
    }
  });

  // src/lxy_health.ts
  function isLxyQuarantined(name) {
    if (!name.startsWith("LXY-")) return false;
    const recent = states[name];
    return recent === "quarantined" || recent !== "healthy" && isUnreachableNode(name);
  }
  function lxyRank(name) {
    if (!name.startsWith("LXY-")) return 0;
    return states[name] === "healthy" ? 0 : states[name] === "degraded" ? 2 : 1;
  }
  var states;
  var init_lxy_health2 = __esm({
    "src/lxy_health.ts"() {
      "use strict";
      init_lxy_health();
      init_node_policy();
      states = lxy_health_default;
    }
  });

  // src/proxy_groups.ts
  function buildGroupByType({
    name,
    icon,
    groupType,
    nodeSource
  }) {
    switch (groupType) {
      case 0:
        return { name, icon, type: "select", ...nodeSource };
      case 1:
        return {
          name,
          icon,
          type: "url-test",
          url: SPEEDTEST_URL,
          interval: 60,
          tolerance: 20,
          lazy: true,
          ...nodeSource
        };
      case 2:
        return {
          name,
          icon,
          type: "load-balance",
          strategy: "sticky-sessions",
          url: SPEEDTEST_URL,
          interval: 60,
          tolerance: 20,
          lazy: true,
          ...nodeSource
        };
    }
  }
  function isTagssExcluded(name) {
    return TAGSS_EXCLUDED_SET.has(name.trim());
  }
  function orderTagssByMeasured(tagssNodes, order) {
    const rank = new Map(order.map((name, i) => [name, i]));
    return [...tagssNodes].map((node) => node.name).filter(isNotNull).filter((name) => !isTagssExcluded(name)).filter((name, idx, arr) => arr.indexOf(name) === idx).sort((a, b) => {
      const ia = rank.get(a) ?? Number.MAX_SAFE_INTEGER;
      const ib = rank.get(b) ?? Number.MAX_SAFE_INTEGER;
      return ia - ib;
    });
  }
  function buildTagssOrdered(tagssNodes, maxMembers) {
    const ordered = orderTagssByMeasured(tagssNodes, TAGSS_MEASURED_ORDER);
    return ordered.length ? ordered.slice(0, maxMembers) : [];
  }
  function buildTagssPool(tagssNodes) {
    return buildTagssOrdered(tagssNodes, TAGSS_MAX_MEMBERS);
  }
  function buildTagssBrowsePool(tagssNodes) {
    const available = new Set(tagssNodes.map((n) => n.name));
    const excluded = new Set(TAGSS_BROWSE_EXCLUDED_NODES);
    return TAGSS_BROWSE_MEASURED_ORDER.filter((name) => available.has(name) && !excluded.has(name));
  }
  function buildTagssBrowseBackups(generalBackups) {
    if (generalBackups.length === 0) return [];
    if (generalBackups.length === 1 && generalBackups[0] === REJECT_TARGET) {
      return [REJECT_TARGET];
    }
    const nonDegraded = generalBackups.filter((name) => lxyRank(name) < 2);
    const pool = nonDegraded.length > 0 ? nonDegraded : generalBackups;
    return [...pool].sort(
      (a, b) => lxyRank(a) - lxyRank(b) || (TAGSS_BROWSE_BACKUP_RANK.get(a) ?? Number.MAX_SAFE_INTEGER) - (TAGSS_BROWSE_BACKUP_RANK.get(b) ?? Number.MAX_SAFE_INTEGER)
    ).slice(0, TAGSS_BROWSE_BACKUP_MAX);
  }
  function buildVideoMembers(nodes) {
    return nodes.filter((node) => !/bkup/i.test(node.name || "")).map((node) => node.name).filter(isNotNull).filter((name) => name.startsWith("LXY-")).sort(
      (a, b) => lxyRank(a) - lxyRank(b) || (VIDEO_PREFERRED_RANK.get(a) ?? Infinity) - (VIDEO_PREFERRED_RANK.get(b) ?? Infinity)
    ).slice(0, 12);
  }
  function buildDownloadMembers(nodes) {
    return nodes.filter((node) => !/bkup/i.test(node.name || "")).map((node) => node.name).filter(isNotNull).filter((name) => name.startsWith("LXY-")).sort(
      (a, b) => lxyRank(a) - lxyRank(b) || (DOWNLOAD_BULK_RANK.get(a) ?? Infinity) - (DOWNLOAD_BULK_RANK.get(b) ?? Infinity)
    ).slice(0, 12);
  }
  function purposeRank(name) {
    const explicit = PURPOSE_RANK[name];
    if (explicit !== void 0) return explicit;
    if (name.endsWith(NODE_SUFFIX)) return REGION_CLUSTER_RANK;
    return 50;
  }
  function orderGroupsByPurpose(groups) {
    return [...groups].sort((a, b) => purposeRank(a.name) - purposeRank(b.name));
  }
  function buildProxyGroups({
    groupType,
    countryNames,
    countryNodes,
    lowCostNodes,
    bkupNodes,
    nonLandingNodes,
    landing,
    landingNodes,
    tagssNodes,
    tagssHighRateMembers,
    tagssOrdered,
    tagssBrowseOrdered,
    browseTagss,
    downloadMembers,
    urnetworkMembers,
    urnetworkEntryMembers,
    defaultProxies,
    defaultProxiesDirect,
    defaultSelector,
    frontProxySelector,
    telegramManual
  }) {
    const hasTW = countryNames.includes("台湾");
    const hasHK = countryNames.includes("香港");
    const hasBkup = bkupNodes.length > 0;
    const availableNames = new Set(
      nonLandingNodes.filter((node) => !node["dialer-proxy"]).map((node) => node.name)
    );
    const approvedBackups = AI_GOOGLE_PREFERRED_NODE_NAMES.filter(
      (name) => availableNames.has(name) && !name.startsWith("TAG-") && !isAiGoogleExcludedNode(name) && !isUnreachableNode(name)
    );
    const accountPool = [.../* @__PURE__ */ new Set([...tagssOrdered, ...approvedBackups])];
    const aiSafeMembers = accountPool.length ? accountPool : [REJECT_TARGET];
    const googleSafeProxies = aiSafeMembers;
    const serviceResidentialChoice = browseTagss && urnetworkMembers.length > 0 ? [PROXY_GROUPS.URNETWORK_SELECT] : [];
    const tagssSelectMembers = (() => {
      const rank = new Map(TAGSS_MEASURED_ORDER.map((name, i) => [name, i]));
      const excludedRank = new Map(TAGSS_EXCLUDED_NODES.map((name, i) => [name, i]));
      return [...tagssNodes].map((node) => node.name).filter(isNotNull).filter((name, idx, arr) => arr.indexOf(name) === idx).sort((a, b) => {
        const ia = rank.get(a) ?? Number.MAX_SAFE_INTEGER;
        const ib = rank.get(b) ?? Number.MAX_SAFE_INTEGER;
        if (ia !== ib) return ia - ib;
        const ea = excludedRank.has(a) ? excludedRank.get(a) : -1;
        const eb = excludedRank.has(b) ? excludedRank.get(b) : -1;
        return ea - eb;
      });
    })();
    const tagssServiceChoice = browseTagss && tagssSelectMembers.length > 0 ? [PROXY_GROUPS.TAGSS_SELECT] : [];
    const telegramPreferredCountries = ["新加坡", "日本", "香港", "美国", "台湾"];
    const TELEGRAM_MEASURED_ORDER = [
      // 2026-11-28 全池实测（每节点 6 轮）：以下 20 个节点 6/6 全通，按中位延迟升序。
      // 上一版名单是花云/LXYbkup 时代的，切到 LXY 后命中 0/20，才会退化成按国家取前 20
      // 把 12 个死点（HK 住宅 IP、HK 高速01/02、JP CTCU）装进组里。
      "LXY-🇸🇬新加坡专线01|BGP|流媒体",
      "LXY-🇸🇬新加坡专线04|BGP|流媒体",
      "LXY-🇸🇬新加坡专线03|BGP|流媒体",
      "LXY-🇸🇬新加坡专线02|BGP|流媒体",
      "LXY-🇸🇬新加坡高速01|BGP|CTCUCM",
      "LXY-🇸🇬新加坡高速02|BGP|CTCUCM",
      "LXY-🇸🇬新加坡高速05|BGP|CTCUCM",
      "LXY-🇸🇬新加坡高速03|BGP|CTCUCM",
      "LXY-🇸🇬新加坡高速04|BGP|CTCUCM",
      "LXY-🇯🇵日本专线02|BGP|流媒体",
      "LXY-🇯🇵日本专线01|BGP|流媒体",
      "LXY-🇯🇵日本专线04|BGP|流媒体",
      "LXY-🇯🇵日本专线03|BGP|流媒体",
      "LXY-🇭🇰香港高速05|BGP|CMCU",
      "LXY-🇭🇰香港高速04|BGP|CMCU",
      "LXY-🇭🇰香港高速03|BGP|CMCU",
      "LXY-🇺🇸美国03|流媒体|0.1x",
      "LXY-🇯🇵日本高速04|BGP|CUCM",
      "LXY-🇯🇵日本高速02|BGP|CUCM",
      "LXY-🇯🇵日本高速01|BGP|CUCM"
    ];
    const isExperimental = (node) => Boolean(node.name?.includes("实验性"));
    const isAdvanced = (node) => Boolean(node.name?.includes("高级"));
    const telegramCandidatesByCountry = telegramPreferredCountries.map(
      (country) => (countryNodes[country] || []).filter(
        (node) => node.name?.startsWith("LXY-") && (telegramManual || !isExperimental(node))
      ).sort((a, b) => {
        const rank = (node) => isExperimental(node) ? 0 : isAdvanced(node) ? 1 : 2;
        return rank(a) - rank(b);
      })
    );
    const telegramLowCostFirst = telegramCandidatesByCountry.flatMap((nodes) => nodes.filter(isExperimental)).map((node) => node.name).filter(isNotNull);
    const telegramRegular = telegramCandidatesByCountry.flatMap((nodes) => nodes.filter((node) => !isExperimental(node))).map((node) => node.name).filter(isNotNull);
    const telegramPool = [
      ...telegramLowCostFirst,
      ...telegramRegular,
      ...nonLandingNodes.filter((node) => node.name?.startsWith("LXY-") && !isExperimental(node)).map((node) => node.name).filter(isNotNull)
    ].filter((name, idx, arr) => arr.indexOf(name) === idx);
    const measuredRank = new Map(TELEGRAM_MEASURED_ORDER.map((name, i) => [name, i]));
    const telegramOrdered = [...telegramPool].sort((a, b) => {
      if (lxyRank(a) !== lxyRank(b)) return lxyRank(a) - lxyRank(b);
      const ia = measuredRank.get(a) ?? Number.MAX_SAFE_INTEGER;
      const ib = measuredRank.get(b) ?? Number.MAX_SAFE_INTEGER;
      return ia - ib;
    });
    const TELEGRAM_MAX_MEMBERS = 20;
    const telegramProxies = telegramOrdered.length ? telegramOrdered.slice(0, TELEGRAM_MAX_MEMBERS) : [REJECT_TARGET];
    const regularNames = nonLandingNodes.filter((node) => !/bkup/i.test(node.name || "")).map((node) => node.name).filter(isNotNull);
    const backupNames = bkupNodes.map((node) => node.name).filter(isNotNull);
    const generalPool = (skipHongKong) => {
      const hongKong = new Set((countryNodes["香港"] || []).map((node) => node.name));
      const pool = [
        .../* @__PURE__ */ new Set([
          ...countryNames.filter((country) => !skipHongKong || country !== "香港").flatMap(
            (country) => countryNodes[country].map((node) => node.name).filter(isNotNull)
          ),
          ...regularNames.filter((name) => !skipHongKong || !hongKong.has(name)),
          ...backupNames
        ])
      ];
      return pool.length ? pool.sort((a, b) => lxyRank(a) - lxyRank(b)) : [REJECT_TARGET];
    };
    const bulkMembers = buildVideoMembers(nonLandingNodes);
    const groups = [
      // 1. 选择代理
      {
        name: PROXY_GROUPS.SELECT,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Proxy.png`,
        type: "select",
        proxies: defaultSelector
      },
      // 2. 手动选择（排除bkup节点，加bkup组入口）
      {
        name: PROXY_GROUPS.MANUAL,
        icon: `${CDN_URL}/gh/shindgewongxj/WHATSINStash@master/icon/select.png`,
        type: "select",
        proxies: regularNames.length || hasBkup ? [...regularNames, ...hasBkup ? [PROXY_GROUPS.BKUP] : []] : [REJECT_TARGET]
      },
      // 3. 自动选择
      {
        name: PROXY_GROUPS.AUTO,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Auto.png`,
        type: "url-test",
        url: SPEEDTEST_URL,
        proxies: generalPool(false),
        interval: 60,
        tolerance: 20,
        lazy: true
      },
      // 4. 故障转移（排除香港节点，HK易受GFW干扰不适合做fallback）
      // 花云整体故障时应尽快切至 bkup：短间隔探测、单次失败即切换。
      {
        name: PROXY_GROUPS.FALLBACK,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Available_1.png`,
        type: "fallback",
        url: SPEEDTEST_URL,
        proxies: generalPool(true),
        interval: 60,
        timeout: 2500,
        "max-failed-times": 1,
        tolerance: 20,
        lazy: true
      },
      // 4b. tagss浏览：TAG 优先，追加普通故障转移的具体非 TAG 候选（不嵌套组）。
      //     放 fallback 而不是 url-test：浏览要的是「稳定」，不是每次探测都换节点；
      //     fallback 只在当前节点真挂时才往后掉。手选依旧走 tagss专线。
      //     成员用**独立浏览池**（HK01 → SG03/02/01 → 欧美后排），与 AI/Google 池分开：
      //     浏览要低延迟，AI/Google 要账号安全，两者不能互相污染。
      //     健康检查换成小型公开 HTTPS 端点（Apple 68B / 200）：Google generate_204
      //     对香港出口并非总是稳定，Cloudflare 端点又可能撞验证页；该端点已实测
      //     香港/新加坡/日本均 200，且能正确认可香港 01。
      browseTagss && tagssBrowseOrdered.length > 0 ? {
        name: PROXY_GROUPS.TAGSS_BROWSE,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Airport.png`,
        type: "fallback",
        url: "https://www.apple.com/library/test/success.html",
        "expected-status": "200",
        interval: 60,
        timeout: 5e3,
        "max-failed-times": 2,
        lazy: true,
        proxies: [
          .../* @__PURE__ */ new Set([
            ...tagssBrowseOrdered,
            ...buildTagssBrowseBackups(generalPool(true))
          ])
        ]
      } : null,
      // 5. AI服务：默认使用 AI故障转移；手选候选也只列安全池里的具体节点，
      //    不再挂“美国节点”等地区组（组内会包含已知送中节点，成为绕过排除的路径）。
      {
        name: PROXY_GROUPS.AI_SERVICE,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/ChatGPT.png`,
        type: "select",
        proxies: [PROXY_GROUPS.AI_FALLBACK, ...aiSafeMembers, ...tagssServiceChoice, ...serviceResidentialChoice]
      },
      // 6. Telegram：独立 fallback 组。以 Telegram Bot API 本身作为健康检查目标，
      //    第一次实际连接失败即触发复检；保持 fallback 而非 url-test，避免稳定时主动换节点。
      //    2026-10-23 用户要求关掉 lazy 做预热：闲置后第一条连接不再撞死节点干等 2.5s。
      //
      //    2026-10-29 晚高峰事故：interval 300s 意味着节点在 Telegram 这条路上变差后，
      //    要等最多 5 分钟才复检换人，期间网关约四成请求报 Timed out/ConnectError
      //    （同节点访问 google/github 仍 0.16–0.7s —— 是到 Telegram DC 的路径差，不是代理坏了）。
      //    改法：成员砍到 10 个 + interval 60s。探测预算 = 10/60s ≈ 10 次/分钟，
      //    与原来 51/300s 基本相同，但发现退化从 ≤300s 缩到 ≤60s。
      {
        name: PROXY_GROUPS.TELEGRAM,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Telegram.png`,
        type: "fallback",
        // 2026-11-08：健康检查探针换成 /bot（稳定 404）。原来探 https://api.telegram.org
        // 并期望 404，但该路径现在 302 到 core.telegram.org，状态码对不上 → 探针判死、
        // 节点在 alive/dead 之间反复跳，fallback 每分钟换一次节点，MTProto 长连接被打断，
        // 用户侧表现为「一卡一卡、丢消息」。/bot 实测 GET/HEAD 都稳定 404。
        url: "https://api.telegram.org/bot",
        "expected-status": "404",
        interval: 60,
        timeout: 5e3,
        "max-failed-times": 2,
        lazy: false,
        proxies: telegramProxies
      },
      // 7. 前置代理 (conditional)
      landing ? {
        name: PROXY_GROUPS.FRONT_PROXY,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Area.png`,
        type: "select",
        proxies: frontProxySelector
      } : null,
      // 8. 落地节点 (conditional)
      landing ? {
        name: PROXY_GROUPS.LANDING,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Airport.png`,
        type: "select",
        proxies: landingNodes.map((node) => node.name).filter(isNotNull)
      } : null,
      // 9. 静态资源
      {
        name: PROXY_GROUPS.STATIC_RESOURCES,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Cloudflare.png`,
        type: "select",
        proxies: defaultProxies
      },
      // 10. 谷歌服务：与 AI服务共用同一安全出口池（已知送中节点全部排除）。
      //     默认入口是 Google故障转移（同池具体节点 + Google 健康检查），避免 select 停在
      //     某个已失效的节点上；安全池为空时 REJECT，不回落到通用美国组。
      {
        name: PROXY_GROUPS.GOOGLE,
        icon: `${CDN_URL}/gh/Orz-3/mini@master/Color/Google.png`,
        type: "select",
        proxies: [PROXY_GROUPS.GOOGLE_FALLBACK, ...googleSafeProxies, ...tagssServiceChoice, ...serviceResidentialChoice]
      },
      // 11. 微软服务
      {
        name: PROXY_GROUPS.MICROSOFT,
        icon: `${CDN_URL}/gh/powerfullz/override-rules@master/icons/Microsoft_Copilot.png`,
        type: "select",
        proxies: defaultProxies
      },
      // 12. 哔哩哔哩
      {
        name: PROXY_GROUPS.BILIBILI,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/bilibili.png`,
        type: "select",
        proxies: hasTW && hasHK ? ["DIRECT", `台湾节点`, `香港节点`] : defaultProxiesDirect
      },
      // 13. Xbox
      {
        name: PROXY_GROUPS.XBOX,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Xbox.png`,
        type: "select",
        proxies: defaultProxies
      },
      // 14. Github
      {
        name: PROXY_GROUPS.GITHUB,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/GitHub.png`,
        type: "select",
        proxies: defaultProxies
      },
      // 15. Video
      {
        name: PROXY_GROUPS.VIDEO,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/YouTube.png`,
        type: "fallback",
        url: "https://www.youtube.com/generate_204",
        "expected-status": "204",
        interval: 120,
        timeout: 5e3,
        lazy: true,
        proxies: bulkMembers.length ? bulkMembers : [REJECT_TARGET]
      },
      // 15a. 下载专用：批量下载主机的专属出口（fallback，纯 LXY，不含 tagss）。
      //      用 fallback 保证一个大文件不会因中途竞速换节点而断；成员只放 LXY 常规节点，
      //      不进任何浏览缺省。组为空（订阅里没有 LXY）时不生成，规则也随之不生成。
      downloadMembers.length > 0 ? {
        name: PROXY_GROUPS.DOWNLOAD,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Download.png`,
        type: "fallback",
        url: SPEEDTEST_URL,
        interval: 60,
        timeout: 5e3,
        "max-failed-times": 2,
        lazy: true,
        proxies: downloadMembers
      } : null,
      // 地区节点 (dynamic, placed between Video and LOW_COST)
      ...countryNames.map((country) => {
        const meta = countriesMeta[country];
        if (!meta) return null;
        const nodeSource = {
          proxies: countryNodes[country]?.map((n) => n.name).filter(isNotNull)
        };
        return buildGroupByType({
          name: `${country}${NODE_SUFFIX}`,
          icon: meta.icon,
          groupType,
          nodeSource
        });
      }),
      // 15. 低倍率节点 (conditional)
      lowCostNodes.length > 0 ? buildGroupByType({
        name: PROXY_GROUPS.LOW_COST,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Lab.png`,
        groupType,
        nodeSource: {
          proxies: lowCostNodes.map((node) => node.name).filter(isNotNull)
        }
      }) : null,
      // 15b. 备用节点 (conditional, url-test). 预热 bkup，避免外层故障转移进入时才开始测速。
      bkupNodes.length > 0 ? {
        name: PROXY_GROUPS.BKUP,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Available_1.png`,
        type: "url-test",
        url: SPEEDTEST_URL,
        interval: 15,
        tolerance: 20,
        lazy: false,
        proxies: bkupNodes.map((node) => node.name).filter(isNotNull)
      } : null,
      // 15c. tagss专线 (conditional, select)：手选组，含全部 tagss 地区（日本/韩国/港台/
      //      澳新/东南亚/欧洲等），给「偶尔切到指定地区购物」用。select 永不健康检查、
      //      不进任何自动池，只能手动选；无 health check = 不耗探测流量。
      tagssSelectMembers.length > 0 ? {
        name: PROXY_GROUPS.TAGSS_SELECT,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Airport.png`,
        type: "select",
        proxies: [...tagssSelectMembers, PROXY_GROUPS.FALLBACK]
      } : null,
      tagssHighRateMembers.length > 0 ? {
        name: PROXY_GROUPS.TAGSS_HIGH_RATE,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Airport.png`,
        type: "select",
        proxies: [...tagssHighRateMembers, PROXY_GROUPS.FALLBACK]
      } : null,
      // 15d. 住宅入口 + 住宅代理 (conditional, select)：URnetwork 免费版美国家宽出口。
      //      出口 IP 会随提供商下线而变，所以只手选、无健康检查、**不进任何自动池**。
      //      `住宅入口` 是链式 UR 节点（dialer-proxy）的首跳：国内直连 UR 边缘时通时断，
      //      经 LXY 美国节点做首跳实测稳定且出口不变（2026-12-08 隔离实例验证）。
      urnetworkMembers.length > 0 ? {
        name: PROXY_GROUPS.URNETWORK_ENTRY,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Airport.png`,
        type: "select",
        proxies: urnetworkEntryMembers.length > 0 ? urnetworkEntryMembers : ["DIRECT"]
      } : null,
      urnetworkMembers.length > 0 ? {
        name: PROXY_GROUPS.URNETWORK_SELECT,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Airport.png`,
        type: "select",
        proxies: urnetworkMembers
      } : null,
      // 16. E-Hentai
      {
        name: PROXY_GROUPS.EHENTAI,
        icon: `${CDN_URL}/gh/powerfullz/override-rules@master/icons/Ehentai.png`,
        type: "select",
        proxies: defaultProxies
      },
      // 17. 广告拦截
      {
        name: PROXY_GROUPS.AD_BLOCK,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/AdBlack.png`,
        type: "select",
        proxies: ["REJECT", "REJECT-DROP", "DIRECT"]
      },
      // 18. Final
      {
        name: PROXY_GROUPS.FINAL,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Final.png`,
        type: "select",
        proxies: [PROXY_GROUPS.SELECT, "DIRECT"]
      },
      // AI故障转移固定放在所有策略组最后；成员是同一安全池的具体节点（优先节点置顶），
      // 不再嵌 bkup 组——嵌套组会绕开已登记风险节点的排除。
      {
        name: PROXY_GROUPS.AI_FALLBACK,
        icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/ChatGPT.png`,
        type: "fallback",
        url: SPEEDTEST_URL,
        proxies: aiSafeMembers,
        interval: 60,
        tolerance: 20,
        lazy: true
      },
      // Google故障转移：与 AI 同一安全池（优先节点置顶），健康检查打 Google 自身端点，
      // 避免 select 默认停在已失效的节点上。
      {
        name: PROXY_GROUPS.GOOGLE_FALLBACK,
        icon: `${CDN_URL}/gh/Orz-3/mini@master/Color/Google.png`,
        type: "fallback",
        url: "https://www.google.com/generate_204",
        proxies: googleSafeProxies.length > 0 ? googleSafeProxies : [REJECT_TARGET],
        interval: 60,
        tolerance: 20,
        lazy: true
      }
    ];
    const finalGroups = groups.filter(isNotNull);
    return browseTagss ? orderGroupsByPurpose(finalGroups) : finalGroups;
  }
  var TAGSS_EXCLUDED_SET, TAGSS_MAX_MEMBERS, TAGSS_BROWSE_BACKUP_RANK, VIDEO_PREFERRED_ORDER, VIDEO_PREFERRED_RANK, DOWNLOAD_BULK_RANK, PURPOSE_RANK, REGION_CLUSTER_RANK;
  var init_proxy_groups = __esm({
    "src/proxy_groups.ts"() {
      "use strict";
      init_constants();
      init_utils();
      init_lxy_health2();
      init_node_policy();
      TAGSS_EXCLUDED_SET = new Set(TAGSS_EXCLUDED_NODES.map((name) => name.trim()));
      TAGSS_MAX_MEMBERS = 20;
      TAGSS_BROWSE_BACKUP_RANK = new Map(
        TAGSS_BROWSE_BACKUP_PREFERRED.map((name, index) => [name, index])
      );
      VIDEO_PREFERRED_ORDER = [
        "LXY-🇸🇬新加坡高速03|BGP|CTCUCM",
        "LXY-🇸🇬新加坡高速05|BGP|CTCUCM",
        "LXY-🇸🇬新加坡高速04|BGP|CTCUCM",
        "LXY-🇸🇬新加坡高速02|BGP|CTCUCM",
        "LXY-🇯🇵日本高速05|BGP|CUCM",
        "LXY-🇯🇵日本高速03|BGP|CUCM",
        "LXY-🇯🇵日本高速02|BGP|CUCM",
        "LXY-🇯🇵日本高速01|BGP|CUCM",
        "LXY-🇯🇵日本专线04|BGP|流媒体",
        "LXY-🇭🇰香港高速03|BGP|CMCU",
        "LXY-🇭🇰香港高速04|BGP|CMCU",
        "LXY-🇭🇰香港高速05|BGP|CMCU"
      ];
      VIDEO_PREFERRED_RANK = new Map(VIDEO_PREFERRED_ORDER.map((name, index) => [name, index]));
      DOWNLOAD_BULK_RANK = new Map(
        [
          "LXY-🇺🇸美国洛杉矶02|流媒体|0.01x",
          "LXY-🇺🇸美国洛杉矶01|流媒体|0.01x",
          "LXY-🇬🇧英国伦敦02|流媒体|0.1x",
          "LXY-🇬🇧英国伦敦01|流媒体|0.1x",
          "LXY-🇺🇸美国04|流媒体|0.1x"
        ].map((name, index) => [name, index])
      );
      PURPOSE_RANK = {
        [PROXY_GROUPS.SELECT]: 0,
        [PROXY_GROUPS.TAGSS_BROWSE]: 1,
        [PROXY_GROUPS.FALLBACK]: 2,
        [PROXY_GROUPS.AUTO]: 3,
        [PROXY_GROUPS.GOOGLE]: 4,
        [PROXY_GROUPS.AI_SERVICE]: 5,
        [PROXY_GROUPS.URNETWORK_SELECT]: 6,
        [PROXY_GROUPS.MANUAL]: 10,
        [PROXY_GROUPS.LOW_COST]: 12,
        [PROXY_GROUPS.BKUP]: 13,
        [PROXY_GROUPS.FRONT_PROXY]: 14,
        [PROXY_GROUPS.LANDING]: 15,
        [PROXY_GROUPS.TAGSS_SELECT]: 16,
        [PROXY_GROUPS.TAGSS_HIGH_RATE]: 17,
        [PROXY_GROUPS.URNETWORK_ENTRY]: 19,
        [PROXY_GROUPS.VIDEO]: 20,
        [PROXY_GROUPS.DOWNLOAD]: 21,
        [PROXY_GROUPS.AI_FALLBACK]: 32,
        [PROXY_GROUPS.GOOGLE_FALLBACK]: 33,
        [PROXY_GROUPS.TELEGRAM]: 40,
        [PROXY_GROUPS.MICROSOFT]: 42,
        [PROXY_GROUPS.GITHUB]: 43,
        [PROXY_GROUPS.BILIBILI]: 44,
        [PROXY_GROUPS.XBOX]: 45,
        [PROXY_GROUPS.STATIC_RESOURCES]: 46,
        [PROXY_GROUPS.EHENTAI]: 47,
        [PROXY_GROUPS.AD_BLOCK]: 48,
        [PROXY_GROUPS.FINAL]: 49
      };
      REGION_CLUSTER_RANK = 11;
    }
  });

  // src/node_parser.ts
  function parseLowCost(nodes) {
    return (nodes || []).filter((proxy) => LOW_COST_NODE_MATCHER.regex.test(proxy.name || ""));
  }
  function isTagssNode(node) {
    return Boolean(node && node.name && node.name.startsWith(TAGSS_NODE_PREFIX));
  }
  function isUrnetworkNode(node) {
    return Boolean(node && node.name && node.name.startsWith(URNETWORK_NODE_PREFIX));
  }
  function partitionUrnetworkNodes(nodes) {
    const urnetworkNodes = [];
    const regularNodes = [];
    for (const node of nodes || []) {
      if (isUrnetworkNode(node)) {
        urnetworkNodes.push(node);
      } else {
        regularNodes.push(node);
      }
    }
    return { urnetworkNodes, regularNodes };
  }
  function partitionTagssNodes(nodes) {
    const tagssNodes = [];
    const regularNodes = [];
    for (const node of nodes || []) {
      if (isTagssNode(node)) {
        tagssNodes.push(node);
      } else {
        regularNodes.push(node);
      }
    }
    return { tagssNodes, regularNodes };
  }
  function parseBkupNodes(nodes) {
    const bkupNodes = [];
    const activeNodes = [];
    for (const node of nodes || []) {
      if (node.name && /bkup/i.test(node.name)) {
        if (!COUNTRY_REGEX_MAP["香港"].test(node.name)) {
          bkupNodes.push(node);
        }
      } else {
        activeNodes.push(node);
      }
    }
    return { bkupNodes, activeNodes };
  }
  function parseNodesByLanding(nodes) {
    const landingNodes = [];
    const nonLandingNodes = [];
    for (const node of nodes || []) {
      const name = node.name;
      if (!name) continue;
      if (node["dialer-proxy"] === "前置代理") {
        landingNodes.push(node);
      } else {
        nonLandingNodes.push(node);
      }
    }
    return { landingNodes, nonLandingNodes };
  }
  function parseCountries(nodes) {
    const countryNodes = /* @__PURE__ */ Object.create(null);
    for (const node of nodes) {
      const name = node.name || "";
      for (const [country, regex] of Object.entries(COUNTRY_REGEX_MAP)) {
        if (!regex.test(name)) continue;
        if (COUNTRY_EXCLUDE_MAP[country]?.test(name)) continue;
        if (!countryNodes[country]) {
          countryNodes[country] = [];
        }
        countryNodes[country].push(node);
        break;
      }
    }
    return countryNodes;
  }
  function getActiveCountryNames(countryNodes, minCount) {
    const filtered = Object.entries(countryNodes).filter(([, nodes]) => nodes.length >= minCount);
    filtered.sort(([a], [b]) => {
      const wa = countriesMeta[a]?.weight ?? Infinity;
      const wb = countriesMeta[b]?.weight ?? Infinity;
      return wa - wb;
    });
    return filtered.map(([country]) => country);
  }
  var COUNTRY_REGEX_MAP, COUNTRY_EXCLUDE_MAP;
  var init_node_parser = __esm({
    "src/node_parser.ts"() {
      "use strict";
      init_constants();
      COUNTRY_REGEX_MAP = Object.fromEntries(
        Object.entries(countriesMeta).map(([country, meta]) => {
          return [country, new RegExp(meta.pattern.replace(/^\(\?i\)/, ""))];
        })
      );
      COUNTRY_EXCLUDE_MAP = Object.fromEntries(
        Object.entries(countriesMeta).filter(([, meta]) => meta.excludePattern).map(([country, meta]) => [country, new RegExp(meta.excludePattern)])
      );
    }
  });

  // src/rules.ts
  function buildRules({
    processRulesEnabled,
    countryNames,
    downloadGroup
  }) {
    const acgripCountry = ACGRIP_COUNTRIES.find((c) => countryNames.includes(c));
    const rules = baseRules(
      acgripCountry ? `${acgripCountry}${NODE_SUFFIX}` : void 0,
      downloadGroup
    );
    return processRulesEnabled ? [...processDirectRules, ...rules] : rules;
  }
  var ACGRIP_COUNTRIES, baseRules, processDirectRules;
  var init_rules = __esm({
    "src/rules.ts"() {
      "use strict";
      init_constants();
      ACGRIP_COUNTRIES = ["香港", "台湾", "新加坡", "美国"];
      baseRules = (acgripGroup, downloadGroup) => [
        // acgrip 直连 5–35s 常超时，必须走代理；但它不能共用 zer0proxy 的目标组：
        // 那是 选择代理，Windows 上前者默认指向 低倍率节点（url-test，含日本实验性节点），
        // 竞速到日本出口就整站 403（实测日本节点根域/forum.php/帖子页全 403，
        // 而同节点访问 example.com/cloudflare.com/discord.com 均 200）。
        ...acgripGroup ? [`DOMAIN-SUFFIX,acgrip.com,${acgripGroup}`] : [],
        // Explicit proxy exceptions take precedence over broad direct domains.
        `RULE-SET,zer0proxy,${PROXY_GROUPS.SELECT}`,
        `RULE-SET,zer0direct,DIRECT`,
        // 批量下载主机 → 下载专用（纯 LXY，不含 tagss）。放在 GEOSITE,github 与
        // StaticResources 之前：objects.githubusercontent.com 等会被这些宽泛规则先接走。
        // 组不存在（订阅里没有 LXY 节点）时不生成，避免引用缺失组导致配置致命错误。
        ...downloadGroup ? DOWNLOAD_HOSTS.map((host) => `DOMAIN,${host},${downloadGroup}`) : [],
        `RULE-SET,ADBlock,${PROXY_GROUPS.AD_BLOCK}`,
        `RULE-SET,AdditionalFilter,${PROXY_GROUPS.AD_BLOCK}`,
        // No dedicated Discord pool: use the existing default proxy, including browse=tagss.
        `GEOSITE,discord,${PROXY_GROUPS.SELECT}`,
        // Narrow exceptions for service-owned assets also matched by generic CDN rules.
        `DOMAIN,cdn.openai.com,${PROXY_GROUPS.AI_SERVICE}`,
        `DOMAIN,status.claude.com,${PROXY_GROUPS.AI_SERVICE}`,
        `DOMAIN,a-cdn.anthropic.com,${PROXY_GROUPS.AI_SERVICE}`,
        `DOMAIN,aicode.googleapis.com,${PROXY_GROUPS.AI_SERVICE}`,
        `DOMAIN,cloudcode-pa.googleapis.com,${PROXY_GROUPS.AI_SERVICE}`,
        `DOMAIN,daily-cloudcode-pa.googleapis.com,${PROXY_GROUPS.AI_SERVICE}`,
        `DOMAIN,generativelanguage.googleapis.com,${PROXY_GROUPS.AI_SERVICE}`,
        `DOMAIN-SUFFIX,googleusercontent.com,${PROXY_GROUPS.GOOGLE}`,
        ...["ajax", "fonts", "chart", "safebrowsing"].map(
          (service) => `DOMAIN,${service}.googleapis.com,${PROXY_GROUPS.GOOGLE}`
        ),
        `DOMAIN-SUFFIX,gstatic.com,${PROXY_GROUPS.GOOGLE}`,
        `DOMAIN-SUFFIX,googlevideo.com,${PROXY_GROUPS.VIDEO}`,
        `DOMAIN-SUFFIX,ytimg.com,${PROXY_GROUPS.VIDEO}`,
        `GEOSITE,telegram,${PROXY_GROUPS.TELEGRAM}`,
        `RULE-SET,StaticResources,${PROXY_GROUPS.STATIC_RESOURCES}`,
        `RULE-SET,CDNResources,${PROXY_GROUPS.STATIC_RESOURCES}`,
        `RULE-SET,AdditionalCDNResources,${PROXY_GROUPS.STATIC_RESOURCES}`,
        // Hand-added AI domains that GEOSITE,category-ai-!cn does not carry yet.
        // Remove once upstream geosite includes them.
        `DOMAIN-SUFFIX,opencode.ai,${PROXY_GROUPS.AI_SERVICE}`,
        `DOMAIN-SUFFIX,muse.ai,${PROXY_GROUPS.AI_SERVICE}`,
        `GEOSITE,category-ai-!cn,${PROXY_GROUPS.AI_SERVICE}`,
        `RULE-SET,BiliIntl,${PROXY_GROUPS.BILIBILI}`,
        `GEOSITE,youtube,${PROXY_GROUPS.VIDEO}`,
        `GEOIP,telegram,${PROXY_GROUPS.TELEGRAM},no-resolve`,
        `GEOSITE,xbox,${PROXY_GROUPS.XBOX}`,
        `GEOSITE,github,${PROXY_GROUPS.GITHUB}`,
        `GEOSITE,netflix,${PROXY_GROUPS.VIDEO}`,
        `GEOSITE,twitch,${PROXY_GROUPS.VIDEO}`,
        `GEOIP,netflix,${PROXY_GROUPS.VIDEO},no-resolve`,
        `GEOSITE,bahamut,${PROXY_GROUPS.VIDEO}`,
        `GEOSITE,pikpak,${PROXY_GROUPS.VIDEO}`,
        `GEOSITE,twitter,${PROXY_GROUPS.SELECT}`,
        `RULE-SET,EHentai,${PROXY_GROUPS.EHENTAI}`,
        `RULE-SET,TikTok,${PROXY_GROUPS.VIDEO}`,
        `RULE-SET,SteamFix,DIRECT`,
        `GEOSITE,steam@cn,DIRECT`,
        `RULE-SET,GoogleFCM,DIRECT`,
        `GEOSITE,google-play@cn,DIRECT`,
        `GEOSITE,microsoft@cn,DIRECT`,
        `GEOSITE,microsoft,${PROXY_GROUPS.MICROSOFT}`,
        `GEOSITE,google,${PROXY_GROUPS.GOOGLE}`,
        `RULE-SET,Crypto,${PROXY_GROUPS.SELECT}`,
        `RULE-SET,GFWList,${PROXY_GROUPS.SELECT}`,
        `GEOIP,private,DIRECT,no-resolve`,
        // 注意：GEOIP,cn 不能带 no-resolve。系统代理模式下客户端只给域名、不给 IP，
        // no-resolve 会让该域名根本没有 IP 可比 → 规则被跳过 → 国内域名落到 MATCH,Final 走代理。
        `GEOIP,cn,DIRECT`,
        `MATCH,${PROXY_GROUPS.FINAL}`
      ];
      processDirectRules = [
        "PROCESS-NAME,v2ray,DIRECT",
        "PROCESS-NAME,Surge,DIRECT",
        "PROCESS-NAME,ss-local,DIRECT",
        "PROCESS-NAME,privoxy,DIRECT",
        "PROCESS-NAME,trojan,DIRECT",
        "PROCESS-NAME,trojan-go,DIRECT",
        "PROCESS-NAME,naive,DIRECT",
        "PROCESS-NAME,CloudflareWARP,DIRECT",
        "PROCESS-NAME,Cloudflare WARP,DIRECT",
        "PROCESS-NAME,p4pclient,DIRECT",
        "PROCESS-NAME,qbittorrent,DIRECT",
        "PROCESS-NAME,Transmission,DIRECT",
        "PROCESS-NAME,aria2c,DIRECT",
        "PROCESS-NAME,fdm,DIRECT",
        "PROCESS-NAME,uTorrent,DIRECT",
        "PROCESS-NAME,WebTorrent,DIRECT",
        "PROCESS-NAME,Thunder,DIRECT",
        "PROCESS-NAME,DownloadService,DIRECT"
      ];
    }
  });

  // src/rule_providers.ts
  var ruleProviders;
  var init_rule_providers = __esm({
    "src/rule_providers.ts"() {
      "use strict";
      init_constants();
      ruleProviders = {
        ADBlock: {
          type: "http",
          behavior: "domain",
          format: "yaml",
          interval: 86400,
          url: `${CDN_URL}/gh/217heidai/adblockfilters@main/rules/adblockmihomolite.yaml`,
          path: "./ruleset/ADBlock.yaml"
        },
        StaticResources: {
          type: "http",
          behavior: "domain",
          format: "text",
          interval: 86400,
          url: "https://ruleset.skk.moe/Clash/domainset/cdn.txt",
          path: "./ruleset/StaticResources.txt"
        },
        CDNResources: {
          type: "http",
          behavior: "classical",
          format: "text",
          interval: 86400,
          url: "https://ruleset.skk.moe/Clash/non_ip/cdn.txt",
          path: "./ruleset/CDNResources.txt"
        },
        TikTok: {
          type: "http",
          behavior: "classical",
          format: "text",
          interval: 86400,
          url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/TikTok.list`,
          path: "./ruleset/TikTok.list"
        },
        EHentai: {
          type: "http",
          behavior: "classical",
          format: "text",
          interval: 86400,
          url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/EHentai.list`,
          path: "./ruleset/EHentai.list"
        },
        SteamFix: {
          type: "http",
          behavior: "classical",
          format: "text",
          interval: 86400,
          url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/SteamFix.list`,
          path: "./ruleset/SteamFix.list"
        },
        GoogleFCM: {
          type: "http",
          behavior: "classical",
          format: "text",
          interval: 86400,
          url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/FirebaseCloudMessaging.list`,
          path: "./ruleset/FirebaseCloudMessaging.list"
        },
        AdditionalFilter: {
          type: "http",
          behavior: "classical",
          format: "text",
          interval: 86400,
          url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/AdditionalFilter.list`,
          path: "./ruleset/AdditionalFilter.list"
        },
        AdditionalCDNResources: {
          type: "http",
          behavior: "classical",
          format: "text",
          interval: 86400,
          url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/AdditionalCDNResources.list`,
          path: "./ruleset/AdditionalCDNResources.list"
        },
        Crypto: {
          type: "http",
          behavior: "classical",
          format: "text",
          interval: 86400,
          url: `${CDN_URL}/gh/powerfullz/override-rules@master/ruleset/Crypto.list`,
          path: "./ruleset/Crypto.list"
        },
        GFWList: {
          type: "http",
          behavior: "domain",
          format: "yaml",
          interval: 86400,
          url: "https://cdn.jsdelivr.net/gh/Loyalsoldier/clash-rules@release/gfw.txt",
          path: "./ruleset/GFWList.yaml"
        },
        zer0direct: {
          type: "http",
          behavior: "domain",
          format: "yaml",
          interval: 86400,
          url: `${CDN_URL}/gh/Zer0wAve/zer0plan@main/ruleset/zer0direct.yaml`,
          path: "./ruleset/zer0direct.yaml"
        },
        zer0proxy: {
          type: "http",
          behavior: "domain",
          format: "yaml",
          interval: 86400,
          url: `${CDN_URL}/gh/Zer0wAve/zer0plan@main/ruleset/zer0proxy.yaml`,
          path: "./ruleset/zer0proxy.yaml"
        },
        BiliIntl: {
          type: "http",
          behavior: "domain",
          format: "text",
          interval: 86400,
          url: `${CDN_URL}/gh/xishang0128/rules@main/biliintl.list`,
          path: "./ruleset/BiliIntl.list"
        }
      };
    }
  });

  // src/dns.ts
  function buildDnsConfig({ mode, ipv6Enabled, fakeIpFilter }) {
    const config = {
      enable: true,
      ipv6: ipv6Enabled,
      "prefer-h3": true,
      "enhanced-mode": mode,
      "default-nameserver": ["223.5.5.5", "119.29.29.29"],
      nameserver: ["223.5.5.5", "119.29.29.29"],
      "proxy-server-nameserver": [
        "https://dns.alidns.com/dns-query",
        "https://doh.pub/dns-query"
      ]
    };
    if (fakeIpFilter) {
      config["fake-ip-filter"] = fakeIpFilter;
    }
    return config;
  }
  function buildDns({ fakeIPEnabled, ipv6Enabled }) {
    if (fakeIPEnabled) {
      return buildDnsConfig({
        mode: "fake-ip",
        ipv6Enabled,
        fakeIpFilter: FAKE_IP_FILTER
      });
    }
    return buildDnsConfig({ mode: "redir-host", ipv6Enabled });
  }
  var FAKE_IP_FILTER, snifferConfig;
  var init_dns = __esm({
    "src/dns.ts"() {
      "use strict";
      FAKE_IP_FILTER = [
        "geosite:private",
        "geosite:connectivity-check",
        "Mijia Cloud",
        "dig.io.mi.com",
        "localhost.ptlogin2.qq.com",
        "*.icloud.com",
        // Telegram 使用长期 MTProto 连接；绕过 Fake-IP 避免网络切换后域名映射与旧连接不同步。
        "+.telegram.org",
        "+.telegram.me",
        "+.t.me",
        "+.telegra.ph",
        "*.stun.*.*",
        "*.stun.*.*.*"
      ];
      snifferConfig = {
        sniff: {
          TLS: {
            ports: [443, 8443]
          },
          HTTP: {
            ports: [80, 8080, 8880]
          },
          QUIC: {
            ports: [443, 8443]
          }
        },
        "override-destination": false,
        enable: true,
        "force-dns-mapping": true,
        "skip-domain": ["Mijia Cloud", "dlg.io.mi.com", "+.push.apple.com"]
      };
    }
  });

  // src/tun.ts
  function buildTunConfig(tunEnabled) {
    return {
      enable: tunEnabled,
      stack: "gvisor",
      device: "mihomo",
      "route-exclude-address": [
        "100.64.0.0/10",
        "fd7a:115c:a1e0::/48",
        "192.168.0.0/16",
        "fd00::/8"
      ],
      "dns-hijack": ["any:53"],
      mtu: 1500
    };
  }
  var init_tun = __esm({
    "src/tun.ts"() {
      "use strict";
    }
  });

  // src/selectors.ts
  function buildBaseLists({
    landing,
    lowCostNodes,
    countryNames,
    nonLandingNodes,
    regexFilter,
    hasTagss,
    hasTagssHighRate,
    hasTagssBrowse,
    hasUrnetwork
  }) {
    const suffixedCountryNames = countryNames.map((c) => c + NODE_SUFFIX);
    const lowCost = lowCostNodes.length > 0;
    const tagssEntry = hasTagss ? [PROXY_GROUPS.TAGSS_SELECT] : [];
    const tagssBrowseEntry = hasTagssBrowse ? [PROXY_GROUPS.TAGSS_BROWSE] : [];
    const urnetworkEntry = hasUrnetwork ? [PROXY_GROUPS.URNETWORK_SELECT] : [];
    const defaultSelector = buildList(
      ...tagssBrowseEntry,
      PROXY_GROUPS.FALLBACK,
      PROXY_GROUPS.AUTO,
      landing && PROXY_GROUPS.LANDING,
      suffixedCountryNames,
      lowCost && PROXY_GROUPS.LOW_COST,
      tagssEntry,
      hasTagssHighRate && PROXY_GROUPS.TAGSS_HIGH_RATE,
      ...urnetworkEntry,
      PROXY_GROUPS.MANUAL,
      "DIRECT"
    );
    const defaultProxies = buildList(
      PROXY_GROUPS.SELECT,
      landing && PROXY_GROUPS.LANDING,
      suffixedCountryNames,
      lowCost && PROXY_GROUPS.LOW_COST,
      PROXY_GROUPS.MANUAL,
      "DIRECT"
    );
    const defaultProxiesDirect = buildList(
      "DIRECT",
      landing && PROXY_GROUPS.LANDING,
      suffixedCountryNames,
      lowCost && PROXY_GROUPS.LOW_COST,
      PROXY_GROUPS.SELECT,
      PROXY_GROUPS.MANUAL
    );
    const defaultFallback = buildList(landing && PROXY_GROUPS.LANDING, suffixedCountryNames);
    const frontProxySelector = buildList(
      suffixedCountryNames,
      "DIRECT",
      !regexFilter && nonLandingNodes.map((node) => node.name).filter(Boolean)
    );
    return {
      defaultProxies,
      defaultProxiesDirect,
      defaultSelector,
      defaultFallback,
      frontProxySelector
    };
  }
  var init_selectors = __esm({
    "src/selectors.ts"() {
      "use strict";
      init_constants();
      init_utils();
    }
  });

  // src/main.ts
  var require_main = __commonJS({
    "src/main.ts"() {
      init_constants();
      init_utils();
      init_args();
      init_proxy_groups();
      init_node_parser();
      init_rules();
      init_lxy_health2();
      init_node_policy();
      init_rule_providers();
      init_dns();
      init_tun();
      init_selectors();
      var geoxURL = {
        geoip: `${CDN_URL}/gh/MetaCubeX/meta-rules-dat@release/geoip.dat`,
        geosite: `${CDN_URL}/gh/MetaCubeX/meta-rules-dat@release/geosite.dat`,
        mmdb: `${CDN_URL}/gh/MetaCubeX/meta-rules-dat@release/country.mmdb`,
        asn: `${CDN_URL}/gh/MetaCubeX/meta-rules-dat@release/GeoLite2-ASN.mmdb`
      };
      function getRawArgs() {
        try {
          return $arguments;
        } catch {
          return {};
        }
      }
      function main(config) {
        const rawArgs = getRawArgs();
        const {
          groupType,
          ipv6Enabled,
          fullConfig,
          keepAliveEnabled,
          fakeIPEnabled,
          regexFilter,
          tunEnabled,
          countryThreshold,
          processRulesEnabled,
          telegramManual,
          browseTagss,
          includeGlobal
        } = buildFeatureFlags(rawArgs);
        if (!config.proxies || !Array.isArray(config.proxies)) {
          throw new Error("[powerfullz 的覆写脚本] 错误：Clash 配置中缺少有效的 proxies 字段");
        }
        config.proxies = config.proxies.filter((node) => !isDisabledNode(node.name));
        const noTagss = parseBool(rawArgs.notagss);
        if (noTagss) {
          config.proxies = config.proxies.filter((node) => !node.name.startsWith("TAG-"));
        }
        const { urnetworkNodes, regularNodes: withoutUrnetwork } = partitionUrnetworkNodes(
          config.proxies
        );
        const { tagssNodes: allTagssNodes, regularNodes } = partitionTagssNodes(withoutUrnetwork);
        const isHighRate = (name) => Number(/丨(\d+(?:\.\d+)?)x\s/u.exec(name)?.[1]) > 1;
        const tagssNodes = allTagssNodes.filter(({ name }) => !isHighRate(name));
        const tagssAutoNodes = tagssNodes.filter(({ name }) => name.includes("丨1x "));
        const tagssHighRateMembers = [
          ...new Set(allTagssNodes.map(({ name }) => name).filter(isHighRate))
        ];
        const quarantined = regularNodes.filter((node) => isLxyQuarantined(node.name));
        const eligibleNodes = regularNodes.filter((node) => !isLxyQuarantined(node.name)).sort((a, b) => lxyRank(a.name) - lxyRank(b.name));
        const { landingNodes, nonLandingNodes } = parseNodesByLanding(eligibleNodes);
        const landing = landingNodes.length > 0 && nonLandingNodes.length > 0;
        const effectiveNodes = landing ? nonLandingNodes : eligibleNodes;
        const { bkupNodes, activeNodes } = parseBkupNodes(effectiveNodes);
        const countryNodes = parseCountries(activeNodes);
        const lowCostNodes = parseLowCost(activeNodes);
        const countryNames = getActiveCountryNames(countryNodes, countryThreshold);
        const tagssOrdered = buildTagssPool(tagssAutoNodes);
        const tagssBrowseOrdered = buildTagssBrowsePool(tagssAutoNodes);
        const tagssBrowseEnabled = browseTagss && tagssBrowseOrdered.length > 0;
        const downloadMembers = buildDownloadMembers(effectiveNodes);
        const urnetworkMembers = [
          ...new Set(
            urnetworkNodes.map((node) => node.name).filter((name) => Boolean(name))
          )
        ];
        const urnetworkEntryMembers = eligibleNodes.filter((node) => /^LXY-.*美国/u.test(node.name || "")).map((node) => node.name).filter((name) => Boolean(name));
        const {
          defaultProxies,
          defaultProxiesDirect,
          defaultSelector,
          defaultFallback,
          frontProxySelector
        } = buildBaseLists({
          landing,
          lowCostNodes,
          countryNames,
          nonLandingNodes,
          regexFilter,
          hasTagss: tagssNodes.length > 0,
          hasTagssHighRate: tagssHighRateMembers.length > 0,
          hasTagssBrowse: tagssBrowseEnabled,
          hasUrnetwork: urnetworkMembers.length > 0
        });
        const proxyGroups = buildProxyGroups({
          regexFilter,
          groupType,
          countryNames,
          countryNodes,
          lowCostNodes,
          bkupNodes,
          nonLandingNodes,
          landing,
          landingNodes,
          tagssNodes,
          tagssHighRateMembers,
          tagssOrdered,
          tagssBrowseOrdered,
          browseTagss: tagssBrowseEnabled,
          downloadMembers,
          urnetworkMembers,
          urnetworkEntryMembers,
          defaultProxies,
          defaultProxiesDirect,
          defaultSelector,
          defaultFallback,
          frontProxySelector,
          telegramManual
        });
        if (noTagss && urnetworkMembers.length > 0) {
          for (const group of proxyGroups) {
            if ([PROXY_GROUPS.AI_SERVICE, PROXY_GROUPS.GOOGLE].includes(group.name)) {
              group.proxies?.push(PROXY_GROUPS.URNETWORK_SELECT);
            }
          }
        }
        if (quarantined.length) {
          proxyGroups.push({
            name: "LXY待复测",
            type: "select",
            proxies: quarantined.map((node) => node.name)
          });
        }
        const globalProxies = proxyGroups.map((item) => String(item.name));
        if (includeGlobal) {
          proxyGroups.push({
            name: PROXY_GROUPS.GLOBAL,
            icon: `${CDN_URL}/gh/Koolson/Qure@master/IconSet/Color/Global.png`,
            "include-all": true,
            type: "select",
            proxies: globalProxies
          });
        }
        const finalRules = buildRules({
          processRulesEnabled,
          countryNames,
          downloadGroup: downloadMembers.length > 0 ? PROXY_GROUPS.DOWNLOAD : void 0
        });
        return {
          ...fullConfig && {
            "mixed-port": 7890,
            "redir-port": 7892,
            "tproxy-port": 7893,
            "routing-mark": 7894,
            "allow-lan": true,
            "bind-address": "*",
            ipv6: ipv6Enabled,
            mode: "rule",
            "unified-delay": true,
            "tcp-concurrent": true,
            "find-process-mode": processRulesEnabled ? "strict" : "off",
            "log-level": "info",
            "geodata-loader": "standard",
            "external-controller": ":9999",
            "disable-keep-alive": !keepAliveEnabled,
            profile: { "store-selected": true }
          },
          ...processRulesEnabled && { "find-process-mode": "strict" },
          rules: finalRules,
          sniffer: snifferConfig,
          dns: buildDns({ fakeIPEnabled, ipv6Enabled }),
          tun: buildTunConfig(tunEnabled),
          "geodata-mode": true,
          "geox-url": geoxURL,
          "proxy-groups": proxyGroups,
          "rule-providers": ruleProviders,
          proxies: config.proxies
        };
      }
      globalThis.main = main;
    }
  });
  require_main();
})();
