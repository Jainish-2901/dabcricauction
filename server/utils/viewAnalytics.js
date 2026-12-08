const crypto = require('crypto');

// In-memory IP -> geo cache so repeated opens from the same IP are instant
const ipGeoCache = new Map();
const MAX_GEO_CACHE = 1000;

const parseDeviceInfo = (userAgent = '', platformHint = '') => {
    const ua = String(userAgent || '');
    const hint = String(platformHint || '').toLowerCase();

    let deviceType = 'Desktop';
    let os = 'Unknown OS';
    let browser = 'Unknown Browser';

    if (hint === 'mobile_android' || ua.toLowerCase().includes('okhttp') || ua.toLowerCase().includes('expo')) {
        deviceType = 'Mobile App';
        os = hint === 'mobile_ios' ? 'iOS' : 'Android';
        browser = 'CricAuction App';
        return { deviceType, os, browser, label: `${os} • ${browser}` };
    }
    if (hint === 'mobile_ios') {
        deviceType = 'Mobile App';
        os = 'iOS';
        browser = 'CricAuction App';
        return { deviceType, os, browser, label: `${os} • ${browser}` };
    }

    if (/iPad|Tablet|PlayBook|Silk/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua))) {
        deviceType = 'Tablet';
    } else if (/Mobile|iPhone|iPod|Android|BlackBerry|IEMobile|Opera Mini/i.test(ua)) {
        deviceType = 'Mobile';
    }

    if (/iPhone|iPad|iPod/i.test(ua)) os = 'iOS';
    else if (/Android/i.test(ua)) os = 'Android';
    else if (/Windows NT/i.test(ua)) os = 'Windows';
    else if (/Mac OS X|Macintosh/i.test(ua)) os = 'macOS';
    else if (/Linux/i.test(ua)) os = 'Linux';

    if (/Edg\//i.test(ua)) browser = 'Edge';
    else if (/OPR\/|Opera/i.test(ua)) browser = 'Opera';
    else if (/SamsungBrowser/i.test(ua)) browser = 'Samsung Internet';
    else if (/CriOS|Chrome/i.test(ua) && !/Edg\//i.test(ua)) browser = 'Chrome';
    else if (/FxiOS|Firefox/i.test(ua)) browser = 'Firefox';
    else if (/Safari/i.test(ua) && !/Chrome|CriOS/i.test(ua)) browser = 'Safari';

    return {
        deviceType,
        os,
        browser,
        label: `${deviceType} (${os} • ${browser})`
    };
};

const extractClientIp = (req) => {
    const xff = req.headers['x-forwarded-for'];
    let ip = '';
    if (typeof xff === 'string' && xff.trim()) {
        ip = xff.split(',')[0].trim();
    } else if (Array.isArray(xff) && xff.length > 0) {
        ip = String(xff[0]).split(',')[0].trim();
    } else {
        ip = req.headers['x-real-ip'] || req.socket?.remoteAddress || req.ip || '';
    }
    return String(ip).replace(/^::ffff:/, '').trim();
};

const isPrivateIp = (ip) => {
    if (!ip) return true;
    return (
        ip === '127.0.0.1' ||
        ip === '::1' ||
        ip.startsWith('10.') ||
        ip.startsWith('192.168.') ||
        /^172\.(1[6-9]|2\d|3[0-1])\./.test(ip)
    );
};

const lookupLocationByIp = async (ip, fallbackCountry = '', fallbackRegion = '') => {
    if (!ip || isPrivateIp(ip)) {
        return { city: 'Local', region: '', country: fallbackCountry, label: 'Local / Private Network' };
    }

    if (ipGeoCache.has(ip)) {
        return ipGeoCache.get(ip);
    }

    const saveCache = (result) => {
        if (ipGeoCache.size >= MAX_GEO_CACHE) {
            const firstKey = ipGeoCache.keys().next().value;
            ipGeoCache.delete(firstKey);
        }
        ipGeoCache.set(ip, result);
        return result;
    };

    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1800);
        const resp = await fetch(`https://ipapi.co/${encodeURIComponent(ip)}/json/`, {
            signal: controller.signal,
            headers: { 'User-Agent': 'CricAuction/1.0' }
        });
        clearTimeout(timer);
        if (resp.ok) {
            const data = await resp.json();
            if (!data.error && (data.city || data.region || data.country_name)) {
                const city = data.city || '';
                const region = data.region || data.region_code || '';
                const country = data.country_name || data.country_code || fallbackCountry;
                const label = [city, region, country].filter(Boolean).join(', ') || 'Unknown Location';
                if (city) {
                    return saveCache({ city, region, country, label });
                }
            }
        }
    } catch (_) {}

    try {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 1800);
        const resp = await fetch(`http://ip-api.com/json/${encodeURIComponent(ip)}?fields=status,country,regionName,city`, {
            signal: controller.signal
        });
        clearTimeout(timer);
        if (resp.ok) {
            const data = await resp.json();
            if (data.status === 'success') {
                const city = data.city || '';
                const region = data.regionName || '';
                const country = data.country || fallbackCountry;
                const label = [city, region, country].filter(Boolean).join(', ') || 'Unknown Location';
                return saveCache({ city, region, country, label });
            }
        }
    } catch (_) {}

    return {
        city: '',
        region: fallbackRegion,
        country: fallbackCountry,
        label: fallbackCountry || 'Unknown Location'
    };
};

const lookupLocation = async (req, ip) => {
    const headerCity = req.headers['x-vercel-ip-city'] || req.headers['cf-ipcity'];
    const headerRegion = req.headers['x-vercel-ip-country-region'] || req.headers['cf-region'];
    const headerCountry = req.headers['x-vercel-ip-country'] || req.headers['cf-ipcountry'];
    if (headerCity) {
        const city = decodeURIComponent(String(headerCity));
        const region = headerRegion ? decodeURIComponent(String(headerRegion)) : '';
        const country = headerCountry ? String(headerCountry) : '';
        const label = [city, region, country].filter(Boolean).join(', ') || 'Unknown Location';
        return { city, region, country, label };
    }

    const fallbackCountry = headerCountry ? String(headerCountry) : '';
    const fallbackRegion = headerRegion ? decodeURIComponent(String(headerRegion)) : '';
    return lookupLocationByIp(ip, fallbackCountry, fallbackRegion);
};

const buildVisitorKey = ({ tournamentId, visitorId, ip, userAgent }) => {
    const cleanVid = String(visitorId || '').trim();
    if (cleanVid) {
        return `${tournamentId}::${cleanVid}`;
    }
    const hash = crypto
        .createHash('sha256')
        .update(`${ip || 'noip'}|${userAgent || 'noua'}`)
        .digest('hex')
        .slice(0, 16);
    return `${tournamentId}::anon_${hash}`;
};

module.exports = {
    parseDeviceInfo,
    extractClientIp,
    lookupLocation,
    lookupLocationByIp,
    buildVisitorKey
};
