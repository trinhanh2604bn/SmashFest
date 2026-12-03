// ShopPage of the Menu scene, laid out from its RectTransforms in the ZIP's Menu.unity (1 unit = var(--u)):
// under the page header a scrolling column of ShopSections. Bundles (Bundle3Item: the bundle's coins on a turning
// sun, two more items in their frames, the name and the purchase button) and Coin Packs (CoinOnlyShopItem: the
// icon, the amount and the purchase button). The Special Offer section is inactive in the scene.
// The names are the game's (IAPLibrary: Small, Medium and Large Bundle; flow.cannonfest.coin1..6). The amounts,
// prices and bundle contents live in IAPLibrary's static constructor and the store, which the archive does not
// keep: those below follow the sprites the game picks for them (Coin2000 ... Coin25000, BundleCoinN) and are this
// build's own. Nothing is sold: a purchase plays the game's purchase screen and grants the items, as the editor's
// ProcessEditorPurchase does.
const u = value => `calc(${Math.round(value * 100) / 100} * var(--u))`;
const amount = value => value.toLocaleString('fr-FR').replace(/\s/g, ' ');

export const coinPacks = [
  { id: 'coin1', coins: 1000, icon: 'ShopCoinsIcon', price: '0,99$' },
  { id: 'coin2', coins: 2000, icon: 'Coin2000', price: '1,99$' },
  { id: 'coin3', coins: 2500, icon: 'Coin2500', price: '2,49$' },
  { id: 'coin4', coins: 5000, icon: 'Coin5000', price: '4,99$' },
  { id: 'coin5', coins: 10000, icon: 'Coin10000', price: '8,99$' },
  { id: 'coin6', coins: 25000, icon: 'Coin25000', price: '19,99$' },
];
// BundleContentItemType: coins (BundleCoinNContentItem), rockets (x count) and unlimited lives (hours).
export const bundles = [
  { id: 'bundle1', name: 'Small Bundle', coins: 2000, coinIcon: 'Coin2000', rockets: 1, hours: 2, price: '4,99$' },
  { id: 'bundle2', name: 'Medium Bundle', coins: 5000, coinIcon: 'Coin5000', rockets: 3, hours: 6, price: '9,99$' },
  { id: 'bundle3', name: 'Large Bundle', coins: 25000, coinIcon: 'Coin25000', rockets: 5, hours: 12, price: '19,99$' },
];

// parent: the home section; sprite(name), element(tag, className, parent, html), click(); buy(item) resolves when
// the purchase is over.
export function createShopPage(parent, { sprite, element, click, buy }) {
  const page = element('section', 'sf-page sf-shop', parent, '<header><h2>Shop</h2></header>');
  page.hidden = true;
  page.style.backgroundImage = `url(${sprite('PageBG')})`;
  page.querySelector('header').style.backgroundImage = `url(${sprite('MenuTopPanelBG')})`;
  const scroll = element('div', 'sf-shop-scroll', page);
  const column = element('div', 'sf-shop-column', scroll);

  // ShopSection header: two halves of the ribbon, the left one mirrored, and the title.
  function header(title, color, height) {
    const node = element('div', 'sf-shop-header', column);
    node.style.height = u(height);
    for (const side of ['sf-flip', '']) {
      const half = element('i', `sf-shop-ribbon ${side}`, node);
      half.style.borderImageSource = `url(${sprite(`ShopSectionHeader${color}`)})`;
    }
    element('h3', '', node, title);
  }
  const priceButton = (node, price, className) => {
    const button = element('button', `sf-shop-buy ${className}`, node, `<i class="sf-shop-buy-front"></i><span>${price}</span>`);
    button.querySelector('.sf-shop-buy-front').style.borderImageSource = `url(${sprite('ShopButton')})`;
    return button;
  };

  header('Bundles', 'Blue', 170);
  for (const bundle of bundles) {
    const item = element('div', 'sf-shop-bundle', column);
    item.style.borderImageSource = `url(${sprite('ShopBundleFrame')})`;
    const top = element('i', 'sf-shop-bundle-top', item);
    top.style.borderImageSource = `url(${sprite('ShopBundleTopBG')})`;
    const bottom = element('i', 'sf-shop-bundle-bottom', item);
    bottom.style.borderImageSource = `url(${sprite('ShopBundleBottomBG')})`;
    element('i', 'sf-shop-bundle-pattern', item).style.backgroundImage = `url(${sprite('PanelDiamond')})`;
    // Coin slot: the coins on CircularJapaneseSun.
    const coin = element('div', 'sf-shop-slot sf-shop-coin', item, `<img class="sf-shop-sun" alt=""><img class="sf-shop-icon" alt=""><b>${amount(bundle.coins)}</b>`);
    coin.querySelector('.sf-shop-sun').src = sprite('CircularJapaneseSun');
    coin.querySelector('.sf-shop-icon').src = sprite(bundle.coinIcon);
    const contents = [['ShopRocket3', `x${bundle.rockets}`, 'Rockets'], ['ShopUnlimitedLife', `${bundle.hours}h`, 'Unlimited lives']];
    contents.forEach(([icon, label, name], index) => {
      const slot = element('div', `sf-shop-slot sf-shop-item sf-shop-item${index + 1}`, item, `<img class="sf-shop-icon" alt="${name}"><b>${label}</b>`);
      slot.style.borderImageSource = `url(${sprite('ShopBundleInsideFrame')})`;
      slot.querySelector('img').src = sprite(icon);
    });
    element('p', 'sf-shop-name', item, bundle.name);
    const button = priceButton(item, bundle.price, 'sf-shop-bundle-buy');
    button.style.borderImageSource = `url(${sprite('ShopBundlePurchaseButtonBack')})`;
    button.setAttribute('aria-label', `${bundle.name}: ${bundle.price}`);
    button.addEventListener('click', () => { click(); buy(bundle); });
  }

  header('Coin Packs', 'Yellow', 200);
  for (const pack of coinPacks) {
    const item = element('div', 'sf-shop-pack', column, `<img class="sf-shop-icon" alt=""><b>${amount(pack.coins)}</b>`);
    item.style.borderImageSource = `url(${sprite('BoardItemBG')})`;
    item.querySelector('img').src = sprite(pack.icon);
    const button = priceButton(item, pack.price, 'sf-shop-pack-buy');
    button.style.borderImageSource = `url(${sprite('ShopButtonBack')})`;
    button.setAttribute('aria-label', `${amount(pack.coins)} coins: ${pack.price}`);
    button.addEventListener('click', () => { click(); buy(pack); });
  }
  return page;
}
