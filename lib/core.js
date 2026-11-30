// Lógica pura: lectura de la lista, reglas de compra y modelo de optimización.
(function (g) {
  const PREFERRED_LANGUAGES = new Set(['English', 'Spanish']);
  // Un idioma preferido gana si cuesta hasta 0,10 € más (empate incluido).
  const LANGUAGE_PENALTY = 0.1001;
  // A igualdad de coste se mantiene la oferta del Wizard, para no pedir cambios inútiles.
  const CHANGE_PENALTY = 0.0005;
  const ACCEPTED_CONDITIONS = new Set(['MT', 'NM', 'EX']);
  const EU_COUNTRIES = new Set([
    'Austria', 'Belgium', 'Bulgaria', 'Croatia', 'Cyprus', 'Czech Republic', 'Czechia',
    'Denmark', 'Estonia', 'Finland', 'France', 'Germany', 'Greece', 'Hungary', 'Ireland',
    'Italy', 'Latvia', 'Lithuania', 'Luxembourg', 'Malta', 'Netherlands', 'Poland',
    'Portugal', 'Romania', 'Slovakia', 'Slovenia', 'Spain', 'Sweden',
  ]);
  const NO_LIMIT = 1000000;

  // Valores orientativos: se editan en la página del optimizador.
  const DEFAULT_SETTINGS = {
    shipping: {
      spain: [
        { maxCards: 15, maxValue: 25, cost: 1.25 },
        { maxCards: 40, maxValue: 25, cost: 2.1 },
        { maxCards: NO_LIMIT, maxValue: 25, cost: 4.5 },
        { maxCards: NO_LIMIT, maxValue: NO_LIMIT, cost: 5.5 },
      ],
      eu: [
        { maxCards: 15, maxValue: 25, cost: 1.75 },
        { maxCards: 40, maxValue: 25, cost: 3.2 },
        { maxCards: NO_LIMIT, maxValue: 25, cost: 7 },
        { maxCards: NO_LIMIT, maxValue: NO_LIMIT, cost: 9.5 },
      ],
    },
  };

  function slugify(name) {
    return name
      .normalize('NFD')
      .replace(/[̀-ͯ]/g, '')
      .replace(/['’.,:!?"]/g, '')
      .replace(/[^A-Za-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  }

  function parseList(text) {
    const merged = new Map();
    for (const raw of text.split(/\r?\n/)) {
      const line = raw.trim();
      if (!line || /^(\/\/|#)/.test(line)) continue;
      if (/^(deck|sideboard|commander|companion|maybeboard|mazo|banquillo)\s*:?$/i.test(line)) continue;
      const match = line.match(/^(?:(\d+)\s*x?\s+)?(.+)$/i);
      const qty = match[1] ? parseInt(match[1], 10) : 1;
      const name = match[2].replace(/\s+\([A-Za-z0-9]{2,6}\)(\s+\S+)?\s*$/, '').trim();
      if (!name || qty < 1) continue;
      const slug = slugify(name);
      const key = slug.toLowerCase();
      if (merged.has(key)) merged.get(key).qty += qty;
      else merged.set(key, { name, slug, qty });
    }
    return [...merged.values()];
  }

  function cardUrl(slug) {
    return `https://www.cardmarket.com/en/Magic/Cards/${encodeURIComponent(slug)}` +
      '?minCondition=3&isSigned=N&isAltered=N&isPlayset=N';
  }

  function isEligible(o) {
    return ACCEPTED_CONDITIONS.has(o.condition) && EU_COUNTRIES.has(o.country) &&
      !o.signed && !o.altered && !o.playset && o.price > 0 && o.qty > 0;
  }

  function adjustedPrice(o) {
    return o.price + (PREFERRED_LANGUAGES.has(o.language) ? 0 : LANGUAGE_PENALTY) +
      (o.fromWizard ? 0 : CHANGE_PENALTY);
  }

  function defaultTiers(country, settings) {
    return country === 'Spain' ? settings.shipping.spain : settings.shipping.eu;
  }

  // Envío con seguimiento: se estima con la tarifa más cara de ese país (la de pedidos grandes).
  function trackedShippingCost(country, settings) {
    return Math.max(...defaultTiers(country, settings).map((t) => t.cost));
  }

  function tiersFor(country, settings, trackedOnly = false) {
    if (trackedOnly) {
      return [{ maxCards: NO_LIMIT, maxValue: NO_LIMIT, cost: trackedShippingCost(country, settings) }];
    }
    const learned = settings.shipping.byCountry && settings.shipping.byCountry[country];
    return learned || defaultTiers(country, settings);
  }

  // Convierte los envíos reales del Wizard en tarifas por país. Para pedidos
  // mayores que los vistos nunca supone un envío más barato que el observado.
  function learnShipping(orders, settings) {
    const grouped = {};
    for (const order of orders) (grouped[order.country] = grouped[order.country] || []).push(order);
    const byCountry = {};
    for (const [country, list] of Object.entries(grouped)) {
      const tiers = [];
      for (const order of [...list].sort((a, b) => a.cards - b.cards)) {
        const last = tiers[tiers.length - 1];
        const cost = Math.max(order.shipping, last ? last.cost : 0);
        const maxValue = Math.max(25, order.value);
        if (last && last.cost === cost) {
          last.maxCards = order.cards;
          last.maxValue = Math.max(last.maxValue, maxValue);
        } else {
          tiers.push({ maxCards: order.cards, maxValue, cost });
        }
      }
      const top = tiers[tiers.length - 1].cost;
      byCountry[country] = tiers.concat(defaultTiers(country, settings)
        .map((tier) => ({ ...tier, cost: Math.max(tier.cost, top) })));
    }
    return byCountry;
  }

  function withLearnedShipping(settings, wizard) {
    if (!wizard) return settings;
    return { shipping: { ...settings.shipping, byCountry: learnShipping(wizard.orders, settings) } };
  }

  // Al mover la única carta de un pedido se ahorra su envío entero. También se
  // revisan los pedidos en los que el envío cuesta más que las cartas.
  function isReviewable(order) {
    return order.cards === 1 || order.shipping > order.value;
  }

  function ordersToReview(wizard) {
    return wizard.orders.filter(isReviewable);
  }

  // Vendedores del Wizard con más inventario: los que más probablemente tienen otras cartas tuyas.
  const SELLERS_TO_CHECK = 4;
  function sellersToCheck(wizard, count = SELLERS_TO_CHECK) {
    return [...wizard.orders]
      .filter((order) => order.inventory > 0)
      .sort((a, b) => b.inventory - a.inventory)
      .slice(0, count)
      .map((order) => ({ seller: order.seller, url: order.sellerUrl }));
  }

  function sellerOffersUrl(sellerUrl, wantslistId) {
    const url = new URL(`${sellerUrl.replace(/\/$/, '')}/Offers/Singles`);
    if (wantslistId) url.searchParams.set('idWantslist', wantslistId);
    url.searchParams.set('sortBy', 'price_asc');
    return url.href;
  }

  function applyNames(wizard, names) {
    const orders = wizard.orders.map((order) => ({
      ...order,
      items: order.items.map((item) => {
        const english = names[item.productId];
        return {
          ...item,
          cardName: english || item.name,
          slug: english ? slugify(english) : `producto-${item.productId}`,
          resolved: Boolean(english),
        };
      }),
    }));
    return { ...wizard, orders };
  }

  function wantsFromWizard(wizard) {
    const merged = new Map();
    for (const order of wizard.orders) {
      const gap = order.shipping - order.value;
      for (const item of order.items) {
        if (!merged.has(item.slug)) {
          merged.set(item.slug, { name: item.cardName, slug: item.slug, qty: 0, review: false, gap: -Infinity });
        }
        const want = merged.get(item.slug);
        want.qty += item.qty;
        if (isReviewable(order) && item.resolved) want.review = true;
        want.gap = Math.max(want.gap, gap);
      }
    }
    return [...merged.values()]
      .sort((a, b) => Number(b.review) - Number(a.review) || b.gap - a.gap)
      .map(({ gap, ...want }) => want);
  }

  // Añade las ofertas del Wizard a las capturadas. Una oferta del Wizard que no
  // cumple las reglas solo se usa si no se ha encontrado otra válida.
  function offersWithWizard(wants, stored, wizard) {
    const merged = {};
    for (const want of wants) {
      const captured = (stored[want.slug] && stored[want.slug].offers) || [];
      const hasValid = captured.some(isEligible);
      const fromWizard = [];
      for (const order of wizard.orders) {
        for (const item of order.items) {
          if (item.slug !== want.slug) continue;
          const offer = {
            id: item.articleId, seller: order.seller, sellerUrl: order.sellerUrl, country: order.country,
            condition: item.condition, language: item.language, expansion: item.expansion, price: item.price,
            qty: item.qty, foil: item.foil, signed: item.signed, altered: item.altered, playset: item.playset,
            fromWizard: true,
          };
          if (!hasValid || isEligible(offer)) fromWizard.push(offer);
        }
      }
      merged[want.slug] = { offers: [...fromWizard, ...captured] };
    }
    return merged;
  }

  function ruleIssues(offer) {
    const issues = [];
    if (!ACCEPTED_CONDITIONS.has(offer.condition)) issues.push(offer.condition);
    if (offer.signed) issues.push('firmada');
    if (offer.altered) issues.push('alterada');
    if (offer.playset) issues.push('playset');
    return issues;
  }

  // Diferencias entre la compra calculada y la propuesta por el Wizard.
  function planChanges(plan, wizard) {
    const planned = new Set(plan.orders.flatMap((order) => order.items.map((item) => item.offer.id)));
    const original = new Set(wizard.orders.flatMap((order) => order.items.map((item) => item.articleId)));
    const remove = wizard.orders.flatMap((order) => order.items
      .filter((item) => !planned.has(item.articleId))
      .map((item) => ({ articleId: item.articleId, cardName: item.cardName, seller: order.seller, price: item.price })));
    const add = plan.orders.flatMap((order) => order.items
      .filter((item) => !original.has(item.offer.id))
      .map((item) => ({
        offerId: item.offer.id, cardIndex: item.offer.cardIndex, cardName: item.cardName, seller: order.seller,
        sellerUrl: item.offer.sellerUrl, pageUrl: item.offer.pageUrl || '', price: item.offer.price, qty: item.qty,
      })));
    return { add, remove };
  }

  function shippingCost(country, cards, value, settings, trackedOnly = false) {
    let best = Infinity;
    for (const t of tiersFor(country, settings, trackedOnly)) {
      if (cards <= t.maxCards && value <= t.maxValue + 1e-9) best = Math.min(best, t.cost);
    }
    return best;
  }

  // Descarta ofertas de un vendedor que nunca convienen: otras suyas de la misma
  // carta son iguales o mejores en precio real y ajustado, y cubren lo necesario.
  function pruneSellerOffers(offers, need) {
    const sorted = [...offers].sort((a, b) => a.adj - b.adj || a.price - b.price);
    const kept = [];
    for (const o of sorted) {
      const covered = kept
        .filter((k) => k.price <= o.price && k.adj <= o.adj)
        .reduce((sum, k) => sum + k.qty, 0);
      if (covered < need) kept.push(o);
    }
    return kept;
  }

  function wrapTerms(terms) {
    const lines = [];
    for (let i = 0; i < terms.length; i += 6) lines.push(' ' + terms.slice(i, i + 6).join(' '));
    return lines.join('\n');
  }

  function signed(coef, name, first) {
    const n = Number(coef.toFixed(4));
    if (n < 0) return `- ${-n} ${name}`;
    return first ? `${n} ${name}` : `+ ${n} ${name}`;
  }

  function buildModel(wants, offersBySlug, settings) {
    const needs = [];
    const shortages = [];
    const pool = [];
    let excluded = 0;

    wants.forEach((want) => {
      const seen = new Set();
      const all = (offersBySlug[want.slug] && offersBySlug[want.slug].offers) || [];
      const eligible = [];
      for (const o of all) {
        if (seen.has(o.id)) continue;
        seen.add(o.id);
        if (isEligible(o) || o.fromWizard) eligible.push({ ...o, adj: adjustedPrice(o) });
        else excluded += 1;
      }
      const stock = eligible.reduce((sum, o) => sum + o.qty, 0);
      const need = Math.min(want.qty, stock);
      if (need < want.qty) shortages.push({ name: want.name, wanted: want.qty, available: need });
      if (need === 0) return;
      const cardIndex = needs.length;
      needs.push({ name: want.name, slug: want.slug, need, eligible });
      const bySeller = new Map();
      for (const o of eligible) {
        if (!bySeller.has(o.seller)) bySeller.set(o.seller, []);
        bySeller.get(o.seller).push(o);
      }
      for (const offers of bySeller.values()) {
        for (const o of pruneSellerOffers(offers, need)) {
          pool.push({ ...o, cardIndex, ub: Math.min(o.qty, need), var: `x${pool.length}` });
        }
      }
    });

    const sellers = new Map();
    for (const o of pool) {
      if (!sellers.has(o.seller)) sellers.set(o.seller, { name: o.seller, country: o.country, trackedOnly: false, offers: [] });
      const seller = sellers.get(o.seller);
      seller.offers.push(o);
      if (o.trackedOnly) seller.trackedOnly = true;
    }

    const objective = pool.map((o) => ({ coef: o.adj, name: o.var }));
    const rows = [];
    const binaries = [];

    needs.forEach((need, c) => {
      const terms = pool.filter((o) => o.cardIndex === c).map((o, i) => signed(1, o.var, i === 0));
      rows.push(`d${c}:\n${wrapTerms(terms)}\n = ${need.need}`);
    });

    [...sellers.values()].forEach((seller, s) => {
      const tiers = tiersFor(seller.country, settings, seller.trackedOnly);
      const maxCards = seller.offers.reduce((sum, o) => sum + o.ub, 0);
      const maxValue = seller.offers.reduce((sum, o) => sum + o.ub * o.price, 0);
      const zs = tiers.map((t, i) => {
        const name = `z${s}_${i}`;
        binaries.push(name);
        objective.push({ coef: t.cost, name });
        return { name, tier: t };
      });

      rows.push(`o${s}:\n${wrapTerms(zs.map((z, i) => signed(1, z.name, i === 0)))}\n <= 1`);

      const cardTerms = seller.offers.map((o, i) => signed(1, o.var, i === 0));
      zs.forEach((z) => cardTerms.push(signed(-Math.min(z.tier.maxCards, maxCards), z.name)));
      rows.push(`n${s}:\n${wrapTerms(cardTerms)}\n <= 0`);

      const valueTerms = seller.offers.map((o, i) => signed(o.price, o.var, i === 0));
      zs.forEach((z) => valueTerms.push(signed(-Math.min(z.tier.maxValue, maxValue), z.name)));
      rows.push(`v${s}:\n${wrapTerms(valueTerms)}\n <= 0`);

      // Refuerzo del modelo: acelera mucho la búsqueda del óptimo.
      const byCard = new Map();
      for (const o of seller.offers) {
        if (!byCard.has(o.cardIndex)) byCard.set(o.cardIndex, []);
        byCard.get(o.cardIndex).push(o);
      }
      for (const [c, offers] of byCard) {
        const cap = Math.min(needs[c].need, offers.reduce((sum, o) => sum + o.ub, 0));
        const terms = offers.map((o, i) => signed(1, o.var, i === 0));
        zs.forEach((z) => terms.push(signed(-cap, z.name)));
        rows.push(`l${s}_${c}:\n${wrapTerms(terms)}\n <= 0`);
      }
    });

    const objectiveTerms = objective.map((t, i) => signed(t.coef, t.name, i === 0));
    const lp = [
      'Minimize',
      `obj:\n${wrapTerms(objectiveTerms)}`,
      'Subject To',
      ...rows,
      'Bounds',
      ...pool.map((o) => ` 0 <= ${o.var} <= ${o.ub}`),
      'General',
      wrapTerms(pool.map((o) => o.var)),
      'Binary',
      wrapTerms(binaries),
      'End',
      '',
    ].join('\n');

    return { lp, needs, shortages, pool, excluded, sellerCount: sellers.size };
  }

  function summarize(picks, settings) {
    const sellers = new Map();
    for (const { offer, qty, cardName } of picks) {
      if (!sellers.has(offer.seller)) {
        sellers.set(offer.seller, { seller: offer.seller, country: offer.country, trackedOnly: false, items: [], cards: 0, value: 0 });
      }
      const s = sellers.get(offer.seller);
      if (offer.trackedOnly) s.trackedOnly = true;
      s.items.push({ cardName, qty, offer });
      s.cards += qty;
      s.value += qty * offer.price;
    }
    const orders = [...sellers.values()].map((s) => ({
      ...s,
      shipping: shippingCost(s.country, s.cards, s.value, settings, s.trackedOnly),
    }));
    orders.sort((a, b) => b.value + b.shipping - (a.value + a.shipping));
    const cardsTotal = orders.reduce((sum, s) => sum + s.value, 0);
    const shippingTotal = orders.reduce((sum, s) => sum + s.shipping, 0);
    return { orders, cardsTotal, shippingTotal, total: cardsTotal + shippingTotal };
  }

  function interpretSolution(primal, model, settings) {
    const picks = [];
    const bought = new Array(model.needs.length).fill(0);
    for (const o of model.pool) {
      const qty = Math.round(primal[o.var] || 0);
      if (qty <= 0) continue;
      bought[o.cardIndex] += qty;
      picks.push({ offer: o, qty, cardName: model.needs[o.cardIndex].name });
    }
    model.needs.forEach((need, c) => {
      if (bought[c] !== need.need) throw new Error(`Solución incompleta para ${need.name}`);
    });
    return summarize(picks, settings);
  }

  // Referencia: cada copia al precio más bajo, sin tener en cuenta el envío.
  function cheapestPerCard(model, settings) {
    const picks = [];
    for (const need of model.needs) {
      let left = need.need;
      for (const offer of [...need.eligible].sort((a, b) => a.price - b.price)) {
        if (left <= 0) break;
        const qty = Math.min(left, offer.qty);
        picks.push({ offer, qty, cardName: need.name });
        left -= qty;
      }
    }
    return summarize(picks, settings);
  }

  g.CMCore = {
    DEFAULT_SETTINGS, NO_LIMIT, LANGUAGE_PENALTY, slugify, parseList, cardUrl, isEligible,
    adjustedPrice, shippingCost, buildModel, interpretSolution, cheapestPerCard, summarize,
    trackedShippingCost, learnShipping, withLearnedShipping, ordersToReview, sellersToCheck, sellerOffersUrl, applyNames, wantsFromWizard, offersWithWizard,
    ruleIssues, planChanges,
  };
})(self);
