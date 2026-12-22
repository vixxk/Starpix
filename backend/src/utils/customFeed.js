const FeedConfig = require('../models/FeedConfig');

/**
 * Load active custom feed configuration for a feed key ('templates' | 'ai_video').
 */
async function getActiveFeedConfig(feedKey) {
  try {
    const cfg = await FeedConfig.findOne({ feedKey, isActive: true }).lean();
    if (!cfg || !Array.isArray(cfg.itemIds) || cfg.itemIds.length === 0) {
      return null;
    }
    const n = Math.max(1, Math.min(50, Number(cfg.topCount) || cfg.itemIds.length));
    return {
      ...cfg,
      topCount: n,
      pinnedIds: cfg.itemIds.slice(0, n).map((id) => String(id)),
    };
  } catch (err) {
    console.warn(`[CustomFeed] Failed to load FeedConfig(${feedKey}):`, err.message);
    return null;
  }
}

/**
 * Move admin-selected top-N items to the front in exact configured order.
 * Any remaining items stay after the top-N in their original order.
 */
function applyCustomFeedOrder(items, activeConfig) {
  if (!Array.isArray(items) || items.length === 0 || !activeConfig || !activeConfig.pinnedIds?.length) {
    return items;
  }

  const pinnedOrderMap = new Map();
  activeConfig.pinnedIds.forEach((id, idx) => {
    if (!pinnedOrderMap.has(id)) pinnedOrderMap.set(id, idx);
  });

  const pinned = [];
  const rest = [];

  for (const item of items) {
    const id = String(item?._id || item?.id || '');
    if (pinnedOrderMap.has(id)) {
      pinned.push({ rank: pinnedOrderMap.get(id), item });
    } else {
      rest.push(item);
    }
  }

  pinned.sort((a, b) => a.rank - b.rank);
  return [...pinned.map((entry) => entry.item), ...rest];
}

module.exports = {
  getActiveFeedConfig,
  applyCustomFeedOrder,
};

