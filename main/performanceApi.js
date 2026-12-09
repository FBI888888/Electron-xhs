/**
 * 数据表现采集API模块
 * 移植自 Python 版本的 blogger_api.py
 */

const {
    getRequestOptions,
    makeRequest,
    forceRotateWebId,
    formatPercentValue,
    formatRatioPercent,
    resolveInteractionRateFromNotesRate
} = require('./api');

// 字段到参数的映射
const FIELD_TO_PARAMS_MAP = {
    '日常笔记-图文+视频-近30天-全流量': { business: 0, noteType: 3, dateType: 1, advertiseSwitch: 1 },
    '日常笔记-图文-近30天-全流量': { business: 0, noteType: 1, dateType: 1, advertiseSwitch: 1 },
    '日常笔记-视频-近30天-全流量': { business: 0, noteType: 2, dateType: 1, advertiseSwitch: 1 },
    '日常笔记-图文+视频-近90天-全流量': { business: 0, noteType: 3, dateType: 2, advertiseSwitch: 1 },
    '日常笔记-图文-近90天-全流量': { business: 0, noteType: 1, dateType: 2, advertiseSwitch: 1 },
    '日常笔记-视频-近90天-全流量': { business: 0, noteType: 2, dateType: 2, advertiseSwitch: 1 },
    '合作笔记-图文+视频-近30天-全流量': { business: 1, noteType: 3, dateType: 1, advertiseSwitch: 1 },
    '合作笔记-图文-近30天-全流量': { business: 1, noteType: 1, dateType: 1, advertiseSwitch: 1 },
    '合作笔记-视频-近30天-全流量': { business: 1, noteType: 2, dateType: 1, advertiseSwitch: 1 },
    '合作笔记-图文+视频-近90天-全流量': { business: 1, noteType: 3, dateType: 2, advertiseSwitch: 1 },
    '合作笔记-图文-近90天-全流量': { business: 1, noteType: 1, dateType: 2, advertiseSwitch: 1 },
    '合作笔记-视频-近90天-全流量': { business: 1, noteType: 2, dateType: 2, advertiseSwitch: 1 },
};

// 用于接口2的映射（business为字符串）
const FIELD_TO_PARAMS_MAP_2 = {
    '日常笔记-图文+视频-近30天-全流量': { business: '0', noteType: 3, dateType: 1, advertiseSwitch: 1 },
    '日常笔记-图文-近30天-全流量': { business: '0', noteType: 1, dateType: 1, advertiseSwitch: 1 },
    '日常笔记-视频-近30天-全流量': { business: '0', noteType: 2, dateType: 1, advertiseSwitch: 1 },
    '日常笔记-图文+视频-近90天-全流量': { business: '0', noteType: 3, dateType: 2, advertiseSwitch: 1 },
    '日常笔记-图文-近90天-全流量': { business: '0', noteType: 1, dateType: 2, advertiseSwitch: 1 },
    '日常笔记-视频-近90天-全流量': { business: '0', noteType: 2, dateType: 2, advertiseSwitch: 1 },
    '合作笔记-图文+视频-近30天-全流量': { business: '1', noteType: 3, dateType: 1, advertiseSwitch: 1 },
    '合作笔记-图文-近30天-全流量': { business: '1', noteType: 1, dateType: 1, advertiseSwitch: 1 },
    '合作笔记-视频-近30天-全流量': { business: '1', noteType: 2, dateType: 1, advertiseSwitch: 1 },
    '合作笔记-图文+视频-近90天-全流量': { business: '1', noteType: 3, dateType: 2, advertiseSwitch: 1 },
    '合作笔记-图文-近90天-全流量': { business: '1', noteType: 1, dateType: 2, advertiseSwitch: 1 },
    '合作笔记-视频-近90天-全流量': { business: '1', noteType: 2, dateType: 2, advertiseSwitch: 1 },
};

function sleep(ms) {
    return new Promise(resolve => setTimeout(resolve, ms));
}

function formatFixed2(value) {
    if (value === null || value === undefined || value === '') return '';
    const num = Number(value);
    return Number.isFinite(num) ? num.toFixed(2) : '';
}

function buildFieldPrefix(params) {
    const businessStr = String(params.business) === '0' ? '日常笔记' : '合作笔记';
    const noteTypeStr = params.noteType === 3 ? '图文+视频' : (params.noteType === 1 ? '图文' : '视频');
    const dateTypeStr = params.dateType === 1 ? '近30天' : '近90天';
    return `数据表现-${businessStr}-${noteTypeStr}-${dateTypeStr}-全流量-`;
}

/**
 * 获取笔记数据表现（接口1：notes_rate）
 */
async function fetchNotesRate(userId, params, cookies) {
    const url = `https://pgy.xiaohongshu.com/api/solar/kol/data_v3/notes_rate?userId=${userId}&business=${params.business}&noteType=${params.noteType}&dateType=${params.dateType}&advertiseSwitch=${params.advertiseSwitch}`;
    const options = getRequestOptions(url, cookies);
    
    try {
        const response = await makeRequest(options);
        
        if (response.statusCode === 200) {
            const result = JSON.parse(response.data);
            if (result.code === 0 && result.success) {
                const rawData = result.data || {};
                const prefix = buildFieldPrefix(params);
                
                // 处理内容类目
                const noteTypeList = rawData.noteType || [];
                const noteTypeContent = noteTypeList.map(item => 
                    `${item.contentTag || ''}(${formatPercentValue(item.percent)})`
                ).join(', ');
                
                // 处理百分数字段
                const pagePercent = rawData.pagePercentVo || {};
                const engageFallback = rawData.mEngagementNum ?? rawData.mengagementNum ?? rawData.interactionMedian;
                
                const extractedData = {
                    [`${prefix}笔记数`]: rawData.noteNumber ?? '',
                    [`${prefix}内容类目及占比`]: noteTypeContent,
                    [`${prefix}中位点赞量`]: rawData.likeMedian ?? '',
                    [`${prefix}中位收藏量`]: rawData.collectMedian ?? '',
                    [`${prefix}中位评论量`]: rawData.commentMedian ?? '',
                    [`${prefix}中位分享量`]: rawData.shareMedian ?? '',
                    [`${prefix}中位关注量`]: rawData.mfollowCnt ?? rawData.mFollowCnt ?? '',
                    [`${prefix}互动率`]: resolveInteractionRateFromNotesRate(rawData),
                    [`${prefix}视频完播率`]: formatPercentValue(rawData.videoFullViewRate),
                    [`${prefix}图文3秒阅读率`]: formatPercentValue(rawData.picture3sViewRate),
                    [`${prefix}千赞笔记比例`]: formatPercentValue(rawData.thousandLikePercent),
                    [`${prefix}百赞笔记比例`]: formatPercentValue(rawData.hundredLikePercent),
                    [`${prefix}阅读量来源-发现页`]: formatRatioPercent(pagePercent.readHomefeedPercent),
                    [`${prefix}阅读量来源-搜索页`]: formatRatioPercent(pagePercent.readSearchPercent),
                    [`${prefix}阅读量来源-关注页`]: formatRatioPercent(pagePercent.readFollowPercent),
                    [`${prefix}阅读量来源-博主个人页`]: formatRatioPercent(pagePercent.readDetailPercent),
                    [`${prefix}阅读量来源-附近页`]: formatRatioPercent(pagePercent.readNearbyPercent),
                    [`${prefix}阅读量来源-其他`]: formatRatioPercent(pagePercent.readOtherPercent),
                    [`${prefix}曝光量来源-发现页`]: formatRatioPercent(pagePercent.impHomefeedPercent),
                    [`${prefix}曝光量来源-搜索页`]: formatRatioPercent(pagePercent.impSearchPercent),
                    [`${prefix}曝光量来源-关注页`]: formatRatioPercent(pagePercent.impFollowPercent),
                    [`${prefix}曝光量来源-博主个人页`]: formatRatioPercent(pagePercent.impDetailPercent),
                    [`${prefix}曝光量来源-附近页`]: formatRatioPercent(pagePercent.impNearbyPercent),
                    [`${prefix}曝光量来源-其他`]: formatRatioPercent(pagePercent.impOtherPercent),
                };

                // 保留中位数兜底值，避免后续 core_data 406/失败时曝光/阅读/互动中位数为空
                const coreFallback = {
                    [`${prefix}曝光中位数`]: rawData.impMedian ?? '',
                    [`${prefix}阅读中位数`]: rawData.readMedian ?? '',
                    [`${prefix}互动中位数`]: engageFallback ?? ''
                };
                
                return { success: true, data: extractedData, coreFallback };
            } else {
                const retryable = result.code === 300013;
                if (retryable) forceRotateWebId(cookies);
                return {
                    success: false,
                    retryable,
                    message: `接口返回错误(${result.code ?? ''}): ${result.msg || '未知错误'}`
                };
            }
        } else if (response.statusCode === 406) {
            // 406表示数据不可用（需允许外层按需重试）
            return { success: false, unavailable: true, retryable: true, message: 'HTTP错误: 406 数据不可用', data: {} };
        } else {
            const retryable = response.statusCode === 0 || response.statusCode === 429 || response.statusCode === 461;
            if (response.statusCode === 429 || response.statusCode === 461) forceRotateWebId(cookies);
            return {
                success: false,
                retryable,
                message: response.error ? `请求失败: ${response.error}` : `HTTP错误: ${response.statusCode}`
            };
        }
    } catch (e) {
        return { success: false, retryable: true, message: `请求异常: ${e.message}` };
    }
}

/**
 * 获取核心数据（接口2：core_data，POST请求）
 */
async function fetchCoreData(userId, params, cookies) {
    const url = 'https://pgy.xiaohongshu.com/api/pgy/kol/data/core_data';
    const postData = JSON.stringify({
        userId: userId,
        business: params.business,
        noteType: params.noteType,
        dateType: params.dateType,
        advertiseSwitch: params.advertiseSwitch
    });
    
    const options = getRequestOptions(url, cookies, 'POST', postData);
    
    try {
        const response = await makeRequest(options, postData);
        
        if (response.statusCode === 200) {
            const result = JSON.parse(response.data);
            if (result.code === 0 && result.success) {
                const sumData = (result.data || {}).sumData || {};
                const prefix = buildFieldPrefix(params);
                
                const extractedData = {
                    [`${prefix}曝光中位数`]: sumData.imp ?? '',
                    [`${prefix}阅读中位数`]: sumData.read ?? '',
                    [`${prefix}互动中位数`]: sumData.engage ?? '',
                    [`${prefix}预估CPM`]: formatFixed2(sumData.cpm),
                    [`${prefix}预估阅读单价`]: formatFixed2(sumData.cpv),
                    [`${prefix}预估互动单价`]: formatFixed2(sumData.cpe),
                };
                
                // 合作笔记添加外溢进店中位数与外溢进店单价字段
                if (String(params.business) === '1') {
                    extractedData[`${prefix}外溢进店中位数`] = sumData.thirdUserNum ?? '';
                    extractedData[`${prefix}预估外溢进店单价`] = formatFixed2(sumData.cpuv);
                }

                // 若 notes_rate 未能取到互动率，记录按核心数据估算的兜底值
                let rateFallback = '';
                const read = Number(sumData.read);
                const engage = Number(sumData.engage);
                if (Number.isFinite(read) && read > 0 && Number.isFinite(engage) && engage >= 0) {
                    rateFallback = `${((engage / read) * 100).toFixed(1)}%`;
                }
                
                return { success: true, data: extractedData, prefix, rateFallback };
            } else {
                const retryable = result.code === 300013;
                if (retryable) forceRotateWebId(cookies);
                return {
                    success: false,
                    retryable,
                    message: `接口返回错误(${result.code ?? ''}): ${result.msg || '未知错误'}`
                };
            }
        } else if (response.statusCode === 406) {
            return { success: false, unavailable: true, retryable: true, message: 'HTTP错误: 406 数据不可用', data: {} };
        } else {
            const retryable = response.statusCode === 0 || response.statusCode === 429 || response.statusCode === 461;
            if (response.statusCode === 429 || response.statusCode === 461) forceRotateWebId(cookies);
            return {
                success: false,
                retryable,
                message: response.error ? `请求失败: ${response.error}` : `HTTP错误: ${response.statusCode}`
            };
        }
    } catch (e) {
        return { success: false, retryable: true, message: `请求异常: ${e.message}` };
    }
}

/**
 * 获取博主数据表现
 */
async function getPerformanceData(userId, selectedFields, cookies) {
    try {
        const combinedData = {};
        const coreFallbacks = {};
        let fatalError = null;
        
        // 如果没有指定字段，则采集全部
        if (!selectedFields || selectedFields.length === 0) {
            selectedFields = Object.keys(FIELD_TO_PARAMS_MAP);
        }

        const runWithRetry = async (fn) => {
            const maxRetries = 3;
            let last = null;
            for (let retryCount = 0; retryCount < maxRetries; retryCount++) {
                last = await fn();
                if (last.success) return last;
                if (!last.retryable && !last.unavailable) return last;
                if (retryCount < maxRetries - 1) await sleep(500 * (retryCount + 1));
            }
            return last;
        };
        
        // 接口1：调用 notes_rate（增加温和节流，避免连续 12 次高频请求触发限流）
        for (let i = 0; i < selectedFields.length; i++) {
            const field = selectedFields[i];
            if (FIELD_TO_PARAMS_MAP[field]) {
                const params = FIELD_TO_PARAMS_MAP[field];
                const result = await runWithRetry(() => fetchNotesRate(userId, params, cookies));
                if (result?.success && result.data) {
                    Object.assign(combinedData, result.data);
                    if (result.coreFallback) {
                        Object.assign(coreFallbacks, result.coreFallback);
                    }
                } else if (result && !result.unavailable && !fatalError) {
                    fatalError = result.message || '数据表现采集失败';
                }
                if (i < selectedFields.length - 1) await sleep(150);
            }
        }
        
        // 接口2：调用 core_data
        for (let i = 0; i < selectedFields.length; i++) {
            const field = selectedFields[i];
            if (FIELD_TO_PARAMS_MAP_2[field]) {
                const params = FIELD_TO_PARAMS_MAP_2[field];
                const result = await runWithRetry(() => fetchCoreData(userId, params, cookies));
                if (result?.success && result.data) {
                    Object.assign(combinedData, result.data);
                    // 若该组合的 notes_rate 缺失或未返回互动率，用 core_data 的 互动/阅读 补算
                    if (result.prefix && result.rateFallback && !combinedData[`${result.prefix}互动率`]) {
                        combinedData[`${result.prefix}互动率`] = result.rateFallback;
                    }
                } else if (result && !result.unavailable && !fatalError) {
                    fatalError = result.message || '核心数据采集失败';
                }
                if (i < selectedFields.length - 1) await sleep(250);
            }
        }

        // 若某些组合的 core_data 缺失，用 notes_rate 抓到的曝光/阅读/互动中位数回填
        for (const [key, value] of Object.entries(coreFallbacks)) {
            if ((combinedData[key] === undefined || combinedData[key] === '') && value !== '' && value !== undefined) {
                combinedData[key] = value;
            }
        }
        
        if (fatalError) {
            return {
                success: false,
                message: fatalError,
                data: combinedData
            };
        }

        return {
            success: true,
            message: '数据表现采集成功',
            data: combinedData
        };
    } catch (e) {
        return { success: false, message: `数据表现采集异常: ${e.message}` };
    }
}

module.exports = {
    getPerformanceData,
    FIELD_TO_PARAMS_MAP
};
