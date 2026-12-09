/**
 * 博主信息采集API模块
 * 移植自 Python 版本的 blogger_api.py
 */

const https = require('https');
const crypto = require('crypto');

// ==================== 签名相关函数 ====================

const lookup = ["Z", "m", "s", "e", "r", "b", "B", "o", "H", "Q", "t", "N", "P", "+", "w", "O", "c", "z", "a", "/", "L", "p", "n", "g", "G", "8", "y", "J", "q", "4", "2", "K", "W", "Y", "j", "0", "D", "S", "f", "d", "i", "k", "x", "3", "V", "T", "1", "6", "I", "l", "U", "A", "F", "M", "9", "7", "h", "E", "C", "v", "u", "R", "X", "5"];

function MD5(res) {
    return crypto.createHash('md5').update(res).digest('hex');
}

function encodeChunk(e, t, n) {
    for (var r, o = [], i = t; i < n; i += 3)
        r = (e[i] << 16 & 16711680) + (e[i + 1] << 8 & 65280) + (255 & e[i + 2]),
            o.push(tripletToBase64(r));
    return o.join("")
}

function tripletToBase64(e) {
    return lookup[e >> 18 & 63] + lookup[e >> 12 & 63] + lookup[e >> 6 & 63] + lookup[63 & e]
}

function encrypt_sign(e, t) {
    var n = "A4NjFqYu5wPHsO0XTdDgMa2r1ZQocVte9UJBvk6/7=yRnhISGKblCWi+LpfE8xzm3"
        , r = "test"
        , o = (new Date).getTime()
    var a = "[object Object]" === Object.prototype.toString.call(t) || "[object Array]" === Object.prototype.toString.call(t);
    return {
        "X-s": function (e) {
            var t, r, o, i, a, s, l, c = "", u = 0;
            for (e = function (e) {
                e = e.replace(/\r\n/g, "\n");
                for (var t = "", n = 0; n < e.length; n++) {
                    var r = e.charCodeAt(n);
                    r < 128 ? t += String.fromCharCode(r) : r > 127 && r < 2048 ? (t += String.fromCharCode(r >> 6 | 192),
                        t += String.fromCharCode(63 & r | 128)) : (t += String.fromCharCode(r >> 12 | 224),
                        t += String.fromCharCode(r >> 6 & 63 | 128),
                        t += String.fromCharCode(63 & r | 128))
                }
                return t
            }(e); u < e.length;)
                i = (t = e.charCodeAt(u++)) >> 2,
                    a = (3 & t) << 4 | (r = e.charCodeAt(u++)) >> 4,
                    s = (15 & r) << 2 | (o = e.charCodeAt(u++)) >> 6,
                    l = 63 & o,
                    isNaN(r) ? s = l = 64 : isNaN(o) && (l = 64),
                    c = c + n.charAt(i) + n.charAt(a) + n.charAt(s) + n.charAt(l);
            return c
        }(MD5([o, r, e, a ? JSON.stringify(t) : ""].join(""))),
        "X-t": o
    }
}

function encodeUtf8(e) {
    for (var t = encodeURIComponent(e), n = [], r = 0; r < t.length; r++) {
        var o = t.charAt(r);
        if ("%" === o) {
            var i = t.charAt(r + 1) + t.charAt(r + 2)
                , a = parseInt(i, 16);
            n.push(a),
                r += 2
        } else
            n.push(o.charCodeAt(0))
    }
    return n
}

function b64Encode(e) {
    for (var t, n = e.length, r = n % 3, o = [], i = 16383, a = 0, s = n - r; a < s; a += i)
        o.push(encodeChunk(e, a, a + i > s ? s : a + i));
    return 1 === r ? (t = e[n - 1],
        o.push(lookup[t >> 2] + lookup[t << 4 & 63] + "==")) : 2 === r && (t = (e[n - 2] << 8) + e[n - 1],
        o.push(lookup[t >> 10] + lookup[t >> 4 & 63] + lookup[t << 2 & 63] + "=")),
        o.join("")
}

var mcr = function (e) {
    for (var t, n, r = 3988292384, o = 256, i = []; o--; i[o] = t >>> 0)
        for (n = 8, t = o; n--;)
            t = 1 & t ? t >>> 1 ^ r : t >>> 1;
    return function (e) {
        if ("string" == typeof e) {
            for (var t = 0, n = -1; t < e.length; ++t)
                n = i[255 & n ^ e.charCodeAt(t)] ^ n >>> 8;
            return ~n ^ r
        }
        for (t = 0, n = -1; t < e.length; ++t)
            n = i[255 & n ^ e[t]] ^ n >>> 8;
        return ~n ^ r
    }
}()

function xsCommon(a1) {
    try {
        var u = "I38rHdgsjopgIvesdVwgIC+oIELmBZ5e3VwXLgFTIxS3bqwErFeexd0ekncAzMFYnqthIhJeSBMDKutRI3KsYorWHPtGrbV0P9WfIi/eWc6eYqtyQApPI37ekmR6QL+5Ii6sdneeSfqYHqwl2qt5B0DBIx+PGDi/sVtkIxdsxuwr4qtiIhuaIE3e3LV0I3VTIC7e0utl2ADmsLveDSKsSPw5IEvsiVtJOqw8BuwfPpdeTFWOIx4TIiu6ZPwrPut5IvlaLbgs3qtxIxes1VwHIkumIkIyejgsY/WTge7eSqte/D7sDcpipedeYrDtIC6eDVw2IENsSqtlnlSuNjVtIvoekqt3cZ7sVo4gIESyIhE2HfquIxhnqz8gIkIfoqwkICqWJ73sdlOeVPw3IvAe0fgedfVtIi5s3IcA2utAIiKsidvekZNeTPt4nAOeWPwEIvkLcA0eSuwuLB/sDqweI3RrIxE5Luwwaqw+rekhZANe1MNe0PwjIveskDoeSmrvIiAsfI/sxBidIkve3PwlIhQk2VtqOqt1IxesTVtjIk0siqwdIh/sjut3wutnsPw5ICclI3l4wA4jwIAsWVw4IE4qIhOsSqtZBbTt/A0ejjp1IkGPGutKoqw3I3OexqtYQL5eicAs3phwIhos3BOs3utscPwaICJsWPwUIigekeqLIxKsSedsSuwFIv3eiqt5Q0ioI3RPIx0ekl5s306sWjJe1qwMICQqIEqmqqw9IiHKIxOeSe88pMKeiVw6IxHIqPwmodveVANsxVtNaVtcI3PiIhp2mutyrqwHI3OsfI6e1uwmpqtnIhSNbutlIxcrm/c9Ii/sfdosS9geVPwttPtNIiVcI3AsfqtYIEAe0SYxIv+aez8GIvpBICde1PwSaqtz+qtMIkPIIhes3AAe6PwlprFMICF4yqtmZVtQIxDwI38ZIi+fIh/e3rvskbkUwVwGIvI68PwaoqwMIE3ekfPkIkZf/B7eDVtpHPtW+AiieduWIkMkguwRIx6sWeY9IxQMPuwqI3MeQPtSrPtWIEP6IvzlICzgZPwDIiLKIhosxuw6sjmFIEG4IC6sfn3s3qwXIv4BIELEalIYIvMS/lh4Ihes0L0eDqwJIE3sxqtwICWgIC/sSuw4Iv+bQqwlIC/sklWmpqteePtPIv6eYqtoIhAsS9bYIE5sDrKsVPtew00s0VwHoMdsfVt4IxesiYKeTVtoIhH3IkTvePwNObRtI36sduwsr/ee6SM7",
            p = {
                s0: 5,
                s1: "",
                x0: "1",
                x1: "4.1.4",
                x2: "Windows",
                x3: "ratlin-shell",
                x4: "0.0.971",
                x5: a1,
                x6: "",
                x7: "",
                x8: u,
                x9: mcr(u),
                x10: 0,
                x11: "lite"
            }
        return b64Encode(encodeUtf8(JSON.stringify(p)))
    } catch (v) {
    }
    return null
}

function getSignHeaders(url, body, cookies) {
    // 从 cookies 中提取 a1
    const match = cookies.match(/a1=([^;]+)/);
    const a1Value = match ? match[1] : null;
    
    const urlObj = new URL(url);
    let x1_data = urlObj.pathname;
    if (urlObj.searchParams.toString()) {
        x1_data += urlObj.search;
    }
    if (body !== null && body !== undefined && body !== "") {
        try {
            body = JSON.stringify(JSON.parse(body));
        } catch (e) {
            body = JSON.stringify(body);
        }
        x1_data = x1_data + body;
    }
    
    const sign = encrypt_sign(x1_data);
    return {
        "X-S-Common": xsCommon(a1Value),
        "X-S": sign["X-s"],
        "X-T": sign["X-t"].toString(),
    }
}

// ==================== HTTP 请求函数 ====================

function makeRequest(options, postData = null) {
    return new Promise((resolve) => {
        const req = https.request(options, (res) => {
            const chunks = [];
            res.on('data', (chunk) => {
                chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
            });
            res.on('end', () => {
                resolve({ statusCode: res.statusCode, data: Buffer.concat(chunks).toString('utf8') });
            });
        });
        
        req.on('error', (e) => {
            resolve({ statusCode: 0, error: e.message });
        });
        
        req.on('timeout', () => {
            req.destroy();
            resolve({ statusCode: 0, error: '请求超时' });
        });
        
        if (postData) {
            req.write(postData);
        }
        req.end();
    });
}

const WEB_ID_ROTATE_INTERVAL = 50;
const DEFAULT_WEB_ID_LENGTH = 32;
const WEB_ID_STATE_KEY = Symbol.for('xhs.pgyWebIdRotator');
const WEB_ID_COOKIE_PATTERN = /(^|;\s*)webId=([^;]*)/i;

function getSharedWebIdState() {
    const existing = globalThis[WEB_ID_STATE_KEY];
    if (existing && existing.entries instanceof Map) {
        return existing;
    }
    const created = {
        requestCount: 0,
        epoch: 0,
        entries: new Map()
    };
    globalThis[WEB_ID_STATE_KEY] = created;
    return created;
}

function generateRandomWebId(length, previous) {
    const size = length >= 8 ? length : DEFAULT_WEB_ID_LENGTH;
    for (let attempt = 0; attempt < 5; attempt++) {
        const candidate = crypto.randomBytes(Math.ceil(size / 2)).toString('hex').slice(0, size);
        if (candidate !== previous) return candidate;
    }
    return crypto.randomBytes(Math.ceil(size / 2)).toString('hex').slice(0, size);
}

function extractWebIdAccountKey(cookies) {
    const a1Match = String(cookies || '').match(/(?:^|;\s*)a1=([^;]+)/i);
    if (a1Match && a1Match[1] && a1Match[1].trim()) {
        return `a1:${a1Match[1].trim()}`;
    }
    const normalized = String(cookies || '').replace(WEB_ID_COOKIE_PATTERN, '$1webId=').trim();
    return `hash:${crypto.createHash('sha256').update(normalized).digest('hex').slice(0, 16)}`;
}

function replaceOrAppendWebId(cookies, webId) {
    if (WEB_ID_COOKIE_PATTERN.test(cookies)) {
        return cookies.replace(WEB_ID_COOKIE_PATTERN, `$1webId=${webId}`);
    }
    const trimmed = cookies.trim().replace(/;+\s*$/, '');
    return trimmed ? `${trimmed}; webId=${webId}` : `webId=${webId}`;
}

/**
 * 每 50 次任意请求更换一次随机 webId（与其他模块共享全局计数）
 */
function applyRotatedWebId(cookies, rotateInterval = WEB_ID_ROTATE_INTERVAL) {
    if (!cookies || !String(cookies).trim()) return cookies;
    const rawCookies = String(cookies);
    const interval = Math.max(1, Math.trunc(rotateInterval));
    const state = getSharedWebIdState();
    state.requestCount += 1;
    if (state.requestCount > interval) {
        state.requestCount = 1;
        state.epoch += 1;
    }

    const accountKey = extractWebIdAccountKey(rawCookies);
    const existingMatch = rawCookies.match(WEB_ID_COOKIE_PATTERN);
    const originalWebId = existingMatch && existingMatch[2] ? existingMatch[2].trim() : '';
    const targetLength = originalWebId.length >= 8 ? originalWebId.length : DEFAULT_WEB_ID_LENGTH;
    let entry = state.entries.get(accountKey);

    if (!entry) {
        const initialWebId =
            state.epoch === 0 && originalWebId.length >= 8
                ? originalWebId
                : generateRandomWebId(targetLength, originalWebId || undefined);
        entry = { epoch: state.epoch, webId: initialWebId };
        state.entries.set(accountKey, entry);
    } else if (entry.epoch !== state.epoch) {
        entry = {
            epoch: state.epoch,
            webId: generateRandomWebId(targetLength, entry.webId)
        };
        state.entries.set(accountKey, entry);
    }

    return replaceOrAppendWebId(rawCookies, entry.webId);
}

/**
 * 触发风控(300013/429/461)时立即强制更换随机 webId
 */
function forceRotateWebId(cookies) {
    if (!cookies || !String(cookies).trim()) return cookies;
    const rawCookies = String(cookies);
    const state = getSharedWebIdState();
    const accountKey = extractWebIdAccountKey(rawCookies);
    const existingMatch = rawCookies.match(WEB_ID_COOKIE_PATTERN);
    const originalWebId = existingMatch && existingMatch[2] ? existingMatch[2].trim() : '';
    const targetLength = originalWebId.length >= 8 ? originalWebId.length : DEFAULT_WEB_ID_LENGTH;
    const current = (state.entries.get(accountKey) && state.entries.get(accountKey).webId) || (originalWebId || undefined);
    const nextWebId = generateRandomWebId(targetLength, current);
    state.entries.set(accountKey, { epoch: state.epoch, webId: nextWebId });
    state.requestCount = 0;
    return replaceOrAppendWebId(rawCookies, nextWebId);
}

function handleRiskControlIfNeeded(statusCode, result, cookies) {
    if (statusCode === 429 || statusCode === 461 || (result && result.code === 300013)) {
        forceRotateWebId(cookies);
    }
}

function formatApiError(result, fallback = '未知错误') {
    const codeTag = result && result.code !== undefined && result.code !== null ? `(${result.code})` : '';
    return `接口返回错误${codeTag}: ${(result && result.msg) || fallback}`;
}

function getRequestOptions(url, cookies, method = 'GET', body = null) {
    const urlObj = new URL(url);
    
    // 每 50 次任意请求更换一次随机 webId
    const rotatedCookies = applyRotatedWebId(cookies);
    
    const signHeaders = getSignHeaders(url, body, rotatedCookies);
    
    return {
        hostname: urlObj.hostname,
        port: 443,
        path: urlObj.pathname + urlObj.search,
        method: method,
        headers: {
            'accept': 'application/json, text/plain, */*',
            'accept-encoding': 'identity',
            'accept-language': 'zh-CN,zh;q=0.9',
            'referer': 'https://pgy.xiaohongshu.com/solar/pre-trade/home',
            'user-agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/127.0.0.0 Safari/537.36',
            'Content-Type': 'application/json;charset=UTF-8',
            'Cookie': rotatedCookies,
            'Host': urlObj.hostname,
            'Connection': 'keep-alive',
            ...signHeaders
        },
        timeout: 10000
    };
}

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

/**
 * 带重试机制的请求包装函数（仅重试瞬时网络/风控错误，不对 HTTP 406 无数据做无意义长等待重试）
 * @param {Function} requestFn - 请求函数
 * @param {number} maxRetries - 最大重试次数
 * @param {number} retryDelay - 初始重试延迟(ms)
 */
async function withRetry(requestFn, maxRetries = 2, retryDelay = 300) {
    let lastResult = null;
    
    for (let retryCount = 0; retryCount < maxRetries; retryCount++) {
        const result = await requestFn();
        lastResult = result;
        
        // 如果成功，直接返回
        if (result.success) {
            return result;
        }
        
        // HTTP 406 表示该博主该维度无数据，不再重试浪费时间
        if (result.unavailable || (result.message && result.message.includes('406'))) {
            break;
        }

        // 仅对明确标记为瞬时可重试的错误（超时/网络抖动/300013/429/461 已轮换 webId）进行快速退避重试
        if (result.retryable && retryCount < maxRetries - 1) {
            await sleep(retryDelay * (retryCount + 1));
            continue;
        }
        
        // 其他错误不重试
        break;
    }
    
    return lastResult;
}

// ==================== API 接口函数 ====================

/**
 * 获取博主个人信息
 */
async function getBloggerInfo(userId, cookies) {
    return withRetry(async () => {
        const url = `https://pgy.xiaohongshu.com/api/solar/cooperator/user/blogger/${userId}`;
        const options = getRequestOptions(url, cookies);
        
        try {
            const response = await makeRequest(options);
            
            if (response.statusCode === 200) {
                const result = JSON.parse(response.data);
                if (result.code === 0 && result.success) {
                    const rawData = result.data || {};
                    
                    // 处理内容标签 (taxonomy2Tags)
                    let contentTags = [];
                    if (rawData.contentTags) {
                        for (const tag of rawData.contentTags) {
                            const taxonomy2Tags = tag.taxonomy2Tags || [];
                            contentTags = contentTags.concat(taxonomy2Tags);
                        }
                    }
                    const contentTagsStr = contentTags.join(', ');
                    
                    // 处理个人标签（保留接口原生 personalTags，并去重合并一级内容标签与特色标签）
                    const personalTagsList = [];
                    const pushPersonalTag = (tag) => {
                        const text = typeof tag === 'string' ? tag.trim() : '';
                        if (text && !personalTagsList.includes(text)) {
                            personalTagsList.push(text);
                        }
                    };
                    if (Array.isArray(rawData.personalTags)) {
                        rawData.personalTags.forEach(pushPersonalTag);
                    }
                    if (rawData.contentTags) {
                        for (const tag of rawData.contentTags) {
                            pushPersonalTag(tag.taxonomy1Tag);
                        }
                    }
                    if (rawData.featureTags && Array.isArray(rawData.featureTags)) {
                        rawData.featureTags.forEach(pushPersonalTag);
                    }
                    const personalTagsStr = personalTagsList.join(', ');
                    const personaTagsStr = Array.isArray(rawData.personalTags)
                        ? rawData.personalTags.filter(Boolean).join(', ')
                        : '';
                    const travelAreasStr = Array.isArray(rawData.travelAreaList)
                        ? rawData.travelAreaList.filter(Boolean).join('、')
                        : '';
                    
                    // 处理签约机构
                    const noteSign = rawData.noteSign;
                    const noteSignName = noteSign ? noteSign.name || '' : '';
                    
                    const clothing = rawData.clothingIndustryPrice || {}
                    const featureTagsStr = Array.isArray(rawData.featureTags) ? rawData.featureTags.filter(Boolean).join(', ') : ''
                    return {
                        success: true,
                        message: '采集成功',
                        data: {
                            name: rawData.name || '',
                            gender: rawData.gender || '',
                            redId: rawData.redId || '',
                            location: rawData.location || '',
                            fansCount: rawData.fansCount || rawData.fansNum || 0,
                            likeCollectCountInfo: rawData.likeCollectCountInfo || 0,
                            personalTags: personalTagsStr,
                            人设标签: personaTagsStr,
                            常驻出行地区: travelAreasStr,
                            picturePrice: rawData.picturePrice || 0,
                            videoPrice: rawData.videoPrice || 0,
                            lowerPrice: rawData.lowerPrice || 0,
                            noteSign: noteSignName,
                            contentTags: contentTagsStr,
                            tradeType: rawData.tradeType || '',
                            currentLevel: rawData.currentLevel !== undefined ? rawData.currentLevel : '',
                            头像: rawData.headPhoto || '',
                            特色标签: featureTagsStr,
                            商业笔记数: rawData.businessNoteCount || 0,
                            下一健康等级: rawData.nextLevel ?? '',
                            近30天涨粉数: rawData.fans30GrowthNum || 0,
                            近30天涨粉率: formatPercentValue(rawData.fans30GrowthRate),
                            预估阅读UV下限: rawData.forecastReadUvLower || 0,
                            预估阅读UV上限: rawData.forecastReadUvUpper || 0,
                            预估人群覆盖率下限: rawData.forecastGroupCoverRateLower || 0,
                            预估人群覆盖率上限: rawData.forecastGroupCoverRateUpper || 0,
                            近90天商家实收: rawData.sellerRealIncomeAmt90d || 0,
                            '48小时邀约回复率': formatPercentValue(rawData.inviteReply48hNumRatio),
                            近30天合作曝光中位数: rawData.accumCoopImpMedinNum30d || 0,
                            '近30天预估CPUV': rawData.estimateCpuv30d || 0,
                            近30天合作笔记数: rawData.coopNoteNum30d || 0,
                            近30天直播场次: rawData.kliveCnt30d || 0,
                            '近90天平均GMV': rawData.avgAgmv90d || 0,
                            场均观看人数: rawData.avgLiveViewerNum || 0,
                            服装行业图文报价: clothing.picturePrice || 0,
                            服装行业视频报价: clothing.videoPrice || 0,
                            买手权限: rawData.hasBuyerAuth ? '是' : '否',
                            优质达人: rawData.newHighQuality ? '是' : '否',
                            图文阅读中位数: rawData.pictureClickMidNum || 0,
                            图文互动中位数: rawData.pictureInterMidNum || 0,
                            视频阅读中位数: rawData.videoClickMidNum || 0,
                            视频互动中位数: rawData.videoInterMidNum || 0,
                            _bloggerClickMidNum: rawData.clickMidNum || 0,
                            _bloggerInterMidNum: rawData.mEngagementNum || rawData.mengagementNum || rawData.interMidNum || 0
                        }
                    };
                } else {
                    const retryable = result.code === 300013;
                    handleRiskControlIfNeeded(response.statusCode, result, cookies);
                    return { success: false, retryable, message: formatApiError(result) };
                }
            } else {
                const retryable = response.statusCode === 0 || response.statusCode === 429 || response.statusCode === 461;
                handleRiskControlIfNeeded(response.statusCode, null, cookies);
                return { success: false, retryable, message: response.error ? `请求失败: ${response.error}` : `HTTP错误: ${response.statusCode}` };
            }
        } catch (e) {
            return { success: false, retryable: true, message: `请求异常: ${e.message}` };
        }
    });
}

/**
 * 获取数据概览（日常 + 合作并发抓取；允许单侧 406 降级保留已成功数据）
 */
async function getDataSummary(userId, cookies) {
    try {
        const [result0, result1] = await Promise.all([
            fetchDataSummary(userId, 0, cookies),
            fetchDataSummary(userId, 1, cookies)
        ]);

        const combined = {
            ...(result0.success && result0.data ? result0.data : {}),
            ...(result1.success && result1.data ? result1.data : {})
        };
        // 避免合作侧为空串覆盖日常侧已有通用指标
        if (result0.success && result0.data) {
            for (const key of ['activeDayInLast7', 'responseRate', 'fans30GrowthRate', 'fans30GrowthBeyondRate']) {
                if ((combined[key] === '' || combined[key] === 0 || combined[key] === undefined) && result0.data[key]) {
                    combined[key] = result0.data[key];
                }
            }
        }

        if (!result0.success && !result1.success) {
            return { success: false, message: `获取数据概览失败: ${result0.message || result1.message}` };
        }
        if (!result0.success && !result0.unavailable) {
            return { success: false, message: `获取日常笔记数据失败: ${result0.message}`, data: combined };
        }
        if (!result1.success && !result1.unavailable) {
            return { success: false, message: `获取合作笔记数据失败: ${result1.message}`, data: combined };
        }
        
        return {
            success: true,
            message: '数据概览采集成功',
            data: combined
        };
    } catch (e) {
        return { success: false, message: `数据概览采集异常: ${e.message}` };
    }
}

function formatPeerCompare(value) {
    const num = Number(value);
    if (!Number.isFinite(num) || num === 0) return '';
    return `优于${num}%的同行`;
}

function formatPercentValue(value) {
    if (value === null || value === undefined) return '';
    const str = String(value).trim();
    if (!str || str === '-' || str === '--') return '';
    if (str.endsWith('%')) return str;
    const num = Number(str);
    if (!Number.isFinite(num)) return str;
    return `${str}%`;
}

function formatRatioPercent(value, digits = 1) {
    if (value === null || value === undefined || value === '') return '';
    const num = Number(value);
    if (!Number.isFinite(num)) return '';
    return `${(num * 100).toFixed(digits)}%`;
}

function roundCost(value) {
    if (value === null || value === undefined || value === '') return 0;
    const num = Number(value);
    if (!Number.isFinite(num)) return 0;
    return Number(num.toFixed(2));
}

function resolveInteractionRateFromNotesRate(rawData) {
    const direct =
        rawData.interactionRate ??
        rawData.interactRate ??
        rawData.engagementRate ??
        rawData.mEngagementRate;
    const formatted = formatPercentValue(direct);
    if (formatted) return formatted;
    const read = Number(rawData.readMedian);
    const engage = Number(rawData.mEngagementNum ?? rawData.mengagementNum ?? rawData.interactionMedian);
    if (Number.isFinite(read) && read > 0 && Number.isFinite(engage) && engage >= 0) {
        return `${((engage / read) * 100).toFixed(1)}%`;
    }
    return '';
}

async function fetchDataSummary(userId, business, cookies) {
    return withRetry(async () => {
        const url = `https://pgy.xiaohongshu.com/api/pgy/kol/data/data_summary?userId=${userId}&business=${business}`;
        const options = getRequestOptions(url, cookies);
        
        try {
            const response = await makeRequest(options);
            
            if (response.statusCode === 200) {
                const result = JSON.parse(response.data);
                if (result.code === 0 && result.success) {
                    const rawData = result.data || {};
                    const commonFields = {
                        activeDayInLast7: rawData.activeDayInLast7 ?? 0,
                        responseRate: formatPercentValue(rawData.responseRate),
                        fans30GrowthRate: formatPercentValue(rawData.fans30GrowthRate),
                        fans30GrowthBeyondRate: formatPeerCompare(rawData.fans30GrowthBeyondRate),
                    };
                    
                    if (business === 0) {
                        // 日常笔记数据
                        const noteTypeList = rawData.noteType || [];
                        const noteTypeStr = noteTypeList.map(item => 
                            `${item.contentTag || ''}(${formatPercentValue(item.percent)})`
                        ).join(', ');
                        
                        return {
                            success: true,
                            data: {
                                ...commonFields,
                                noteNumber: rawData.noteNumber || 0,
                                noteType: noteTypeStr,
                                dateKey: rawData.dateKey || '',
                                daily_mAccumImpNum: rawData.mAccumImpNum || 0,
                                daily_mValidRawReadFeedNum: rawData.mValidRawReadFeedNum || 0,
                                daily_mEngagementNum: rawData.mEngagementNum || 0,
                                daily_mAccumImpCompare: formatPeerCompare(rawData.mAccumImpCompare),
                                daily_mValidRawReadFeedCompare: formatPeerCompare(rawData.mValidRawReadFeedCompare),
                                daily_mEngagementNumCompare: formatPeerCompare(rawData.mEngagementNumCompare),
                                博主优势: rawData.kolAdvantage || '',
                                博主优势说明: rawData.kolAdvantageHover || '',
                                合作行业名称: Array.isArray(rawData.tradeNames) ? rawData.tradeNames.join('、') : '',
                                邀约次数: rawData.inviteNum || 0,
                                图文案例数: rawData.pictureCase || 0,
                                视频案例数: rawData.videoCase || 0,
                                是否易合作: rawData.easyConnect ? '是' : '否',
                                是否活跃: rawData.isActive ? '是' : '否'
                            }
                        };
                    } else {
                        // 合作笔记数据
                        return {
                            success: true,
                            data: {
                                ...commonFields,
                                coop_mAccumImpNum: rawData.mAccumImpNum || 0,
                                coop_mValidRawReadFeedNum: rawData.mValidRawReadFeedNum || 0,
                                coop_mEngagementNum: rawData.mEngagementNum || 0,
                                coop_mAccumImpCompare: formatPeerCompare(rawData.mAccumImpCompare),
                                coop_mValidRawReadFeedCompare: formatPeerCompare(rawData.mValidRawReadFeedCompare),
                                coop_mEngagementNumCompare: formatPeerCompare(rawData.mEngagementNumCompare),
                                estimatePictureCpm: roundCost(rawData.estimatePictureCpm),
                                estimateVideoCpm: roundCost(rawData.estimateVideoCpm),
                                estimatePictureCpmCompare: formatPeerCompare(rawData.estimatePictureCpmCompare),
                                estimateVideoCpmCompare: formatPeerCompare(rawData.estimateVideoCpmCompare),
                                picReadCost: roundCost(rawData.picReadCost),
                                videoReadCostV2: roundCost(rawData.videoReadCostV2),
                                picReadCostCompare: formatPeerCompare(rawData.picReadCostCompare),
                                videoReadCostCompare: formatPeerCompare(rawData.videoReadCostCompare),
                                estimatePictureEngageCost: roundCost(rawData.estimatePictureEngageCost),
                                estimateVideoEngageCost: roundCost(rawData.estimateVideoEngageCost),
                                estimatePictureEngageCostCompare: formatPeerCompare(rawData.estimatePictureEngageCostCompare),
                                estimateVideoEngageCostCompare: formatPeerCompare(rawData.estimateVideoEngageCostCompare),
                                estimatePictureCpuv: roundCost(rawData.estimatePictureCpuv),
                                estimateVideoCpuv: roundCost(rawData.estimateVideoCpuv),
                                estimatePictureCpuvCompare: formatPeerCompare(rawData.estimatePictureCpuvCompare),
                                estimateVideoCpuvCompare: formatPeerCompare(rawData.estimateVideoCpuvCompare),
                                coop_mCpuvNum: rawData.mCpuvNum || 0,
                                coop_mCpuvNumCompare: formatPeerCompare(rawData.mCpuvNumCompare),
                            }
                        };
                    }
                } else {
                    handleRiskControlIfNeeded(response.statusCode, result, cookies);
                    return { success: false, message: formatApiError(result) };
                }
            } else if (response.statusCode === 406) {
                return { success: false, unavailable: true, message: 'HTTP错误: 406' };
            } else {
                handleRiskControlIfNeeded(response.statusCode, null, cookies);
                return { success: false, message: `HTTP错误: ${response.statusCode}` };
            }
        } catch (e) {
            return { success: false, message: `请求异常: ${e.message}` };
        }
    });
}

/**
 * 获取粉丝指标
 */
async function getFansSummary(userId, cookies) {
    return withRetry(async () => {
        const url = `https://pgy.xiaohongshu.com/api/solar/kol/data_v3/fans_summary?userId=${userId}`;
        const options = getRequestOptions(url, cookies);
        
        try {
            const response = await makeRequest(options);
            
            if (response.statusCode === 200) {
                const result = JSON.parse(response.data);
                if (result.code === 0 && result.success) {
                    const rawData = result.data || {};
                    
                    return {
                        success: true,
                        message: '粉丝指标采集成功',
                        data: {
                            '粉丝指标-粉丝增量': rawData.fansIncreaseNum ?? '',
                            '粉丝指标-粉丝量变化幅度': rawData.fansGrowthRate != null && rawData.fansGrowthRate !== '' ? `${rawData.fansGrowthRate}%` : '',
                            '粉丝指标-活跃粉丝占比': rawData.activeFansRate != null && rawData.activeFansRate !== '' ? `${rawData.activeFansRate}%` : '',
                            '粉丝指标-阅读粉丝占比': rawData.readFansRate != null && rawData.readFansRate !== '' ? `${rawData.readFansRate}%` : '',
                            '粉丝指标-互动粉丝占比': rawData.engageFansRate != null && rawData.engageFansRate !== '' ? `${rawData.engageFansRate}%` : '',
                            '粉丝指标-下单粉丝占比': rawData.payFansUserRate30d != null && rawData.payFansUserRate30d !== '' ? `${rawData.payFansUserRate30d}%` : '',
                            '粉丝指标-涨粉优于同行': rawData.fansGrowthBeyondRate != null && rawData.fansGrowthBeyondRate !== '' ? `${rawData.fansGrowthBeyondRate}%` : '',
                            '粉丝指标-活跃粉丝数': rawData.activeFansL28 ?? '',
                            '粉丝指标-活跃优于同行': rawData.activeFansBeyondRate != null && rawData.activeFansBeyondRate !== '' ? `${rawData.activeFansBeyondRate}%` : '',
                            '粉丝指标-互动粉丝数': rawData.engageFansL30 ?? '',
                            '粉丝指标-互动优于同行': rawData.engageFansBeyondRate != null && rawData.engageFansBeyondRate !== '' ? `${rawData.engageFansBeyondRate}%` : '',
                            '粉丝指标-阅读粉丝数': rawData.readFansIn30 ?? '',
                            '粉丝指标-阅读优于同行': rawData.readFansBeyondRate != null && rawData.readFansBeyondRate !== '' ? `${rawData.readFansBeyondRate}%` : '',
                            '粉丝指标-下单粉丝数': rawData.payFansUserNum30d ?? ''
                        }
                    };
                } else {
                    handleRiskControlIfNeeded(response.statusCode, result, cookies);
                    return { success: false, message: formatApiError(result) };
                }
            } else {
                handleRiskControlIfNeeded(response.statusCode, null, cookies);
                return { success: false, message: `HTTP错误: ${response.statusCode}` };
            }
        } catch (e) {
            return { success: false, message: `请求异常: ${e.message}` };
        }
    });
}

/**
 * 获取粉丝画像
 */
async function getFansProfile(userId, cookies) {
    return withRetry(async () => {
        const url = `https://pgy.xiaohongshu.com/api/solar/kol/data/${userId}/fans_profile`;
        const options = getRequestOptions(url, cookies);
        
        try {
            const response = await makeRequest(options);
            
            if (response.statusCode === 200) {
                const result = JSON.parse(response.data);
                if (result.code === 0 && result.success) {
                    const rawData = result.data || {};
                    
                    // 处理性别分布
                    const gender = rawData.gender || {};
                    const hasGender = gender.male != null || gender.female != null;
                    const malePercent = (Number(gender.male) || 0) * 100;
                    const femalePercent = (Number(gender.female) || 0) * 100;
                    const genderStr = hasGender ? `男${malePercent.toFixed(2)}%，女${femalePercent.toFixed(2)}%` : '';
                    
                    // 处理年龄分布
                    const ages = rawData.ages || [];
                    const agesStr = ages.map(item => 
                        `${(item.group || '').trim() || '未知'} ${((item.percent || 0) * 100).toFixed(1)}%`
                    ).join('，');
                    
                    // 处理省份分布（取前20）
                    const provinces = (rawData.provinces || []).slice(0, 20);
                    const provincesStr = provinces.map(item => 
                        `${(item.name || '').trim() || '未知'} ${((item.percent || 0) * 100).toFixed(1)}%`
                    ).join('，');
                    
                    // 处理城市分布（取前9）
                    const cities = (rawData.cities || []).slice(0, 9);
                    const citiesStr = cities.map(item => 
                        `${(item.name || '').trim() || '未知'} ${((item.percent || 0) * 100).toFixed(1)}%`
                    ).join('，');
                    
                    // 处理设备分布（取前10）
                    const devices = (rawData.devices || []).slice(0, 10);
                    const devicesStr = devices.map(item => 
                        `${(item.desc || '').trim() || '未知'} ${((item.percent || 0) * 100).toFixed(1)}%`
                    ).join('，');
                    
                    // 处理兴趣分布（取前20）
                    const interests = (rawData.interests || []).slice(0, 20);
                    const interestsStr = interests.map(item => 
                        `${(item.name || '').trim() || '未知'} ${((item.percent || 0) * 100).toFixed(1)}%`
                    ).join('，');
                    
                    return {
                        success: true,
                        message: '粉丝画像采集成功',
                        data: {
                            '粉丝画像-性别分布': genderStr,
                            '粉丝画像-年龄分布': agesStr,
                            '粉丝画像-地域分布-按省份': provincesStr,
                            '粉丝画像-地域分布-按城市': citiesStr,
                            '粉丝画像-用户设备分布': devicesStr,
                            '粉丝画像-用户兴趣': interestsStr,
                        }
                    };
                } else {
                    handleRiskControlIfNeeded(response.statusCode, result, cookies);
                    return { success: false, message: formatApiError(result) };
                }
            } else {
                handleRiskControlIfNeeded(response.statusCode, null, cookies);
                return { success: false, message: `HTTP错误: ${response.statusCode}` };
            }
        } catch (e) {
            return { success: false, message: `请求异常: ${e.message}` };
        }
    });
}

/**
 * 获取近期合作品牌
 * 从笔记详情接口获取brandName
 */
async function getRecentBrands(userId, cookies) {
    return withRetry(async () => {
        const url = `https://pgy.xiaohongshu.com/api/solar/kol/data_v2/notes_detail?advertiseSwitch=1&orderType=1&pageNumber=1&pageSize=20&userId=${userId}&noteType=3&isThirdPlatform=0`;
        const options = getRequestOptions(url, cookies);
        
        try {
            const response = await makeRequest(options);
            
            if (response.statusCode === 200) {
                const result = JSON.parse(response.data);
                if (result.code === 0 && result.success) {
                    const list = result.data?.list || [];
                    
                    // 提取所有非空的brandName并去重
                    const brands = new Set();
                    for (const note of list) {
                        if (note.brandName) {
                            brands.add(note.brandName);
                        }
                    }
                    
                    return {
                        success: true,
                        message: '近期合作品牌采集成功',
                        data: {
                            recentBrands: Array.from(brands).join(', ')
                        }
                    };
                } else {
                    handleRiskControlIfNeeded(response.statusCode, result, cookies);
                    return { success: false, message: formatApiError(result) };
                }
            } else {
                handleRiskControlIfNeeded(response.statusCode, null, cookies);
                return { success: false, message: `HTTP错误: ${response.statusCode}` };
            }
        } catch (e) {
            return { success: false, message: `请求异常: ${e.message}` };
        }
    });
}

/**
 * 获取核心数据的 cpuv (外溢进店单价)
 */
async function getCoreDataCpuv(userId, cookies) {
    try {
        const getCpuv = async (dateType) => {
            return withRetry(async () => {
                const url = `https://pgy.xiaohongshu.com/api/pgy/kol/data/core_data`;
                const body = JSON.stringify({
                    userId: userId,
                    business: 1,
                    noteType: 3,
                    dateType: dateType,
                    advertiseSwitch: 1
                });
                const options = getRequestOptions(url, cookies, 'POST', body);
                
                try {
                    const response = await makeRequest(options, body);
                    if (response.statusCode === 200) {
                        const result = JSON.parse(response.data);
                        if (result.code === 0 && result.success) {
                            const cpuv = result.data?.sumData?.cpuv || 0;
                            return { success: true, cpuv: Number(cpuv).toFixed(2) };
                        }
                        handleRiskControlIfNeeded(response.statusCode, result, cookies);
                        return { success: false, message: formatApiError(result) };
                    }
                    if (response.statusCode === 406) {
                        return { success: false, unavailable: true, message: 'HTTP错误: 406', cpuv: '0.00' };
                    }
                    handleRiskControlIfNeeded(response.statusCode, null, cookies);
                    return {
                        success: false,
                        message: response.error ? `请求失败: ${response.error}` : `HTTP错误: ${response.statusCode}`
                    };
                } catch(e) {
                    return { success: false, message: `请求异常: ${e.message}` };
                }
            });
        };

        const [r30, r90] = await Promise.all([getCpuv(1), getCpuv(2)]);
        const fatal = [r30, r90].find((item) => !item.success && !item.unavailable);
        if (fatal) {
            return { success: false, message: fatal.message || '外溢进店单价获取失败' };
        }
        
        return {
            success: true,
            message: '核心数据采集成功',
            data: {
                '笔记数据-合作笔记-图文+视频-近30天-全流量-外溢进店单价': r30.success ? r30.cpuv : '0.00',
                '笔记数据-合作笔记-图文+视频-近90天-全流量-外溢进店单价': r90.success ? r90.cpuv : '0.00'
            }
        };
    } catch(e) {
        return { success: false, message: `外溢进店单价抓取异常: ${e.message}` };
    }
}

function mapNotesRateFields(rawData, prefix = '') {
    const page = rawData.pagePercentVo || {};
    const fields = {
        互动率: resolveInteractionRateFromNotesRate(rawData),
        互动优于同行: formatPeerCompare(rawData.interactionBeyondRate),
        百赞笔记占比: formatPercentValue(rawData.hundredLikePercent),
        千赞笔记占比: formatPercentValue(rawData.thousandLikePercent),
        视频完播率: formatPercentValue(rawData.videoFullViewRate),
        图文3秒阅读率: formatPercentValue(rawData.picture3sViewRate),
        点赞中位数: rawData.likeMedian ?? 0,
        收藏中位数: rawData.collectMedian ?? 0,
        评论中位数: rawData.commentMedian ?? 0,
        分享中位数: rawData.shareMedian ?? 0,
        中位关注量: rawData.mfollowCnt ?? rawData.mFollowCnt ?? 0,
        '曝光来源-发现页': formatRatioPercent(page.impHomefeedPercent),
        '曝光来源-搜索': formatRatioPercent(page.impSearchPercent),
        '曝光来源-关注': formatRatioPercent(page.impFollowPercent)
    };
    if (!prefix) return fields;
    return Object.fromEntries(Object.entries(fields).map(([key, value]) => [prefix + key, value]));
}

async function fetchNotesRateByDate(userId, cookies, dateType, business = 0) {
    const url = `https://pgy.xiaohongshu.com/api/solar/kol/data_v3/notes_rate?userId=${userId}&business=${business}&noteType=3&dateType=${dateType}&advertiseSwitch=1`;
    const options = getRequestOptions(url, cookies);
    const response = await makeRequest(options);
    if (response.statusCode === 406) {
        return { success: false, unavailable: true, message: 'HTTP错误: 406' };
    }
    if (response.statusCode !== 200) {
        handleRiskControlIfNeeded(response.statusCode, null, cookies);
        return { success: false, message: `HTTP错误: ${response.statusCode}` };
    }
    const result = JSON.parse(response.data);
    if (result.success !== true || result.code !== 0) {
        handleRiskControlIfNeeded(response.statusCode, result, cookies);
        return { success: false, message: formatApiError(result, '笔记数据获取失败') };
    }
    return { success: true, data: result.data || {} };
}

async function getNotesRate(userId, cookies) {
    return withRetry(async () => {
        try {
            const [r30, r90, coop30, coop90] = await Promise.all([
                fetchNotesRateByDate(userId, cookies, 1, 0),
                fetchNotesRateByDate(userId, cookies, 2, 0),
                fetchNotesRateByDate(userId, cookies, 1, 1),
                fetchNotesRateByDate(userId, cookies, 2, 1)
            ]);
            const data = {
                ...(r30.success ? mapNotesRateFields(r30.data) : {}),
                ...(r90.success ? mapNotesRateFields(r90.data, '近90天') : {}),
                ...(coop30.success ? {
                    合作笔记近30天互动率: resolveInteractionRateFromNotesRate(coop30.data),
                    合作笔记近30天视频完播率: formatPercentValue(coop30.data.videoFullViewRate)
                } : {}),
                ...(coop90.success ? {
                    合作笔记近90天互动率: resolveInteractionRateFromNotesRate(coop90.data),
                    合作笔记近90天视频完播率: formatPercentValue(coop90.data.videoFullViewRate)
                } : {})
            };
            if (!r30.success && !r90.success && !coop30.success && !coop90.success) {
                return r30;
            }
            return {
                success: true,
                message: '笔记数据采集成功',
                data
            };
        } catch (e) {
            return { success: false, message: `请求异常: ${e.message}` };
        }
    });
}

async function fetchFansHistoryByDate(userId, cookies, dateType) {
    const labels = { 1: '近30日', 2: '近60日' };
    return withRetry(async () => {
        try {
            const url = `https://pgy.xiaohongshu.com/api/solar/kol/data/${userId}/fans_overall_new_history?dateType=${dateType}&increaseType=1`;
            const options = getRequestOptions(url, cookies);
            const response = await makeRequest(options);
            if (response.statusCode === 406) {
                return { success: false, unavailable: true, message: 'HTTP错误: 406' };
            }
            if (response.statusCode !== 200) {
                const retryable = response.statusCode === 0 || response.statusCode === 429 || response.statusCode === 461;
                handleRiskControlIfNeeded(response.statusCode, null, cookies);
                return { success: false, retryable, message: response.error ? `请求失败: ${response.error}` : `HTTP错误: ${response.statusCode}` };
            }
            const result = JSON.parse(response.data);
            if (result.success !== true || result.code !== 0) {
                const retryable = result.code === 300013;
                handleRiskControlIfNeeded(response.statusCode, result, cookies);
                return { success: false, retryable, message: formatApiError(result, '粉丝趋势获取失败') };
            }
            const raw = result.data || {};
            const label = labels[dateType];
            return {
                success: true,
                data: {
                    [`${label}粉丝增量`]: raw.fansNumInc ?? '',
                    [`${label}粉丝增量幅度`]: raw.fansNumIncRate != null ? `${(Number(raw.fansNumIncRate) * 100).toFixed(2)}%` : ''
                }
            };
        } catch (e) {
            return { success: false, retryable: true, message: `请求异常: ${e.message}` };
        }
    });
}

async function getFansHistory(userId, cookies) {
    const [r30, r60] = await Promise.all([
        fetchFansHistoryByDate(userId, cookies, 1),
        fetchFansHistoryByDate(userId, cookies, 2)
    ]);
    const data = {
        ...(r30.success ? r30.data : {}),
        ...(r60.success ? r60.data : {})
    };
    if (!r30.success && !r60.success) {
        return r30;
    }
    const fatal = [r30, r60].find((item) => !item.success && !item.unavailable);
    if (fatal) {
        return { success: false, message: fatal.message, data };
    }
    return { success: true, message: '粉丝趋势采集成功', data };
}

module.exports = {
    getBloggerInfo,
    getDataSummary,
    getFansSummary,
    getFansProfile,
    getRecentBrands,
    getCoreDataCpuv,
    getNotesRate,
    getFansHistory,
    getRequestOptions,
    makeRequest,
    getSignHeaders,
    applyRotatedWebId,
    forceRotateWebId,
    formatPercentValue,
    formatRatioPercent,
    resolveInteractionRateFromNotesRate,
    mapNotesRateFields,
    WEB_ID_ROTATE_INTERVAL
};
