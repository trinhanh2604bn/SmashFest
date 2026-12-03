"""Copy the original game's UI sprites and sounds into src/ui/.

Usage (from lo-gom, needs ffmpeg): python scripts/import-ui.py <zip>
Sprites come from Ingredients/output/unity/sprites/ (already cropped to their sprite rects) and are
written as WebP; the splash and home backgrounds are scaled down to 1536 px. Every clip of
Ingredients/output/unity/audio/ (the AudioData clips: music, interface and effects) is copied to
src/ui/audio/ as it is, with spaces in names turned into underscores.
"""
import pathlib, subprocess, sys, tempfile, zipfile

root = pathlib.Path(__file__).resolve().parent.parent
archive = zipfile.ZipFile(sys.argv[1] if len(sys.argv) > 1 else root / '../../smash-fest-547-apkpure-9774a5_Ingredients.zip')
sprites = [
    # Gameplay HUD and settings.
    'BallSignBG', 'BallSignTextBG', 'HardBallSignBG', 'HardBallSignTextBG', 'SuperHardBallSignBG', 'SuperHardBallSignTextBG',
    'GameplaySettingsBack', 'GameplaySettingsIcon', 'GameplaySettingsNormalFront', 'GameplaySettingsHardFront',
    'GameplaySettingsSuperHardFront', 'GameplaySettingsActiveFront', 'GameplaySettingsDeactiveFront',
    'GameplaySettingsExitFront', 'GameplayExitIcon', 'SettingsMusicOnIcon', 'SettingsMusicOffIcon', 'SettingsSoundOnIcon',
    'SettingsSoundOffIcon', 'SettingsHapticOnIcon', 'SettingsHapticOffIcon', 'CoinIcon', 'CoinGlow',
    # Win screen, loading, New Item cards and popups.
    'LogoBackground', 'FestText', 'LogoLetterFirstS', 'LogoLetterM', 'LogoLetterA', 'LogoLetterSecondS', 'LogoLetterH',
    'LoadingIcon', 'TutorialJar', 'TutorialStone', 'TutorialBox', 'TutorialLog', 'TutorialIce', 'TutorialTnt',
    'GreenButton', 'RedButton', 'RedHeader', 'BlueHeader', 'PopupCloseBack', 'PopupCloseFront', 'Star', 'JapaneseSun',
    # Splash and the Menu scene's home page.
    'GameSplash', 'HomeBG', 'HomepageLifeCoinButton', 'LifeIcon', 'PlusIcon', 'AllButtonsBack', 'HardLevelButton',
    'SuperHardLevelButton', 'ButtonShine', 'BottomPanelBg', 'BottomPanelBigBg', 'BottomPanelBigSide', 'BottomPanelBorder',
    'BottomPanelSeperator', 'HomeIcon', 'ShopIcon', 'SettingsIcon', 'PageBG', 'MenuTopPanelBG', 'SettingsPanelBG',
    # Popups of the Gameplay and Menu scenes (ExitPopup, PrelevelPopup, EgoPopup, MoreLivesPopup, NoAdsPopup).
    'PopupFrame', 'PopupFrameMask', 'HeaderFrame', 'PurpleHeader', 'BlueGradient', 'PurpleGradient', 'RedGradient',
    'BlueMainWhitePanel', 'PurpleMainWhitePanel', 'RedMainWhitePanel', 'PanelDiamond', 'WhitePanel', 'BrokenLife',
    'WarningIcon', 'PinkButton', 'PrelevelBoosterBack', 'PrelevelBoosterUnselectedBG', 'PrelevelBoosterSelectedBG',
    'PrelevelRocketIcon', 'PrelevelRocketIconLocked', 'GiftBoxBarLockedPanelFront', 'GiftBoxBarLockedPanelBack', 'Lock',
    'EgoBG', 'EgoMiddleBG', 'Ego_5Badge', 'PopupCoin', 'AdIcon', 'NoAdsIcon', 'NoAdsIconFull', 'UnlimitedLifeIcon',
    'Clock', 'ClockBG', 'ClockPiece', 'ClockDot', 'Tick', 'Confetti_Rectangle', 'Flash01', 'Glow_02',
    'PrelevelBoosterPlusSign', 'PrelevelBoosterCountSign', 'SkullIcon',
    # Tutorials (TutorialIntro hand, table and Blocker cards), the home balloon, the Rocket booster and first-try
    # streak (Gift Box), and the shop (ShopPage, coin packs, bundles, purchase popups).
    'TutorialHand', 'TutorialArrow', 'TutorialTextBG', 'TutorialHorizontalTable', 'TutorialVerticalTable',
    'TutorialRotatingTable', 'BlockerTutorialImage', 'Balloon', 'PrelevelBoosterSelectedSign', 'PrelevelBoosterFreePanelBG',
    'Rocket3', 'RocketBody02', 'RocketHead01', 'RocketGold', 'StreakGift0', 'StreakGift0Locked', 'StreakGift1', 'StreakGift2',
    'StreakGift3', 'StreakGiftInfoTooltip', 'GiftBoxBarBack', 'GiftBoxBarFrame', 'GiftBoxBarFront', 'GiftBoxBarLockedFrame',
    'GiftBoxBarSeperator', 'InfoIcon', 'Cross', 'BoardItemBG', 'CircularJapaneseSun', 'ShopBundleBottomBG', 'ShopBundleFrame', 'ShopBundleGoldBottomBG', 'ShopBundleGoldInsideFrame',
    'ShopBundleGoldPurchaseButtonBack', 'ShopBundleGoldTopBG', 'ShopBundleInsideFrame', 'ShopBundlePurchaseButtonBack',
    'ShopBundleTopBG', 'ShopButton', 'ShopButtonBack', 'ShopCoinsIcon', 'ShopRocket3', 'ShopSectionHeaderBlue',
    'ShopSectionHeaderPurple', 'ShopSectionHeaderYellow', 'ShopUnlimitedLife', 'Coin2000', 'Coin2500', 'Coin5000', 'Coin10000',
    'Coin25000', 'PurchaseBackground', 'PurchaseBar',
    # Coin turning animation (CoinTurn, CoinTurnWin) and the win coin text.
    *[f'coins_{index:02d}' for index in range(0, 35, 2)],
]
large = {'GameSplash': 1536, 'HomeBG': 1536}
stretched = {
    'AllButtonsBack', 'GreenButton', 'RedButton', 'PinkButton', 'HardLevelButton', 'SuperHardLevelButton',
    'BlueMainWhitePanel', 'PurpleMainWhitePanel', 'RedMainWhitePanel', 'WhitePanel', 'PopupFrame', 'PopupFrameMask',
    'EgoBG', 'EgoMiddleBG', 'ClockBG', 'HomepageLifeCoinButton', 'SettingsPanelBG', 'BlueGradient', 'PurpleGradient',
    'RedGradient', 'TutorialTextBG', 'BoardItemBG', 'ShopBundleTopBG', 'ShopBundleBottomBG', 'GiftBoxBarBack', 'GiftBoxBarFrame', 'GiftBoxBarFront', 'ShopBundleFrame',
    'ShopBundleInsideFrame', 'ShopBundleGoldInsideFrame', 'ShopButtonBack', 'ShopBundlePurchaseButtonBack',
    'ShopBundleGoldPurchaseButtonBack', 'ShopSectionHeaderBlue', 'ShopSectionHeaderPurple', 'ShopSectionHeaderYellow', 'BallSignBG', 'BallSignTextBG', 'HardBallSignBG', 'HardBallSignTextBG', 'SuperHardBallSignBG',
    'SuperHardBallSignTextBG', 'BottomPanelBg', 'BottomPanelBigBg', 'BlueHeader', 'PurpleHeader', 'RedHeader',
}
out = root / 'src/ui'
out.mkdir(exist_ok=True)
with tempfile.TemporaryDirectory() as temp:
    for name in sprites:
        source = pathlib.Path(temp) / f'{name}.png'
        source.write_bytes(archive.read(f'Ingredients/output/unity/sprites/{name}.png'))
        # Nine-sliced and stretched sprites are lossless: their middle rows and columns are stretched, and lossy
        # colour noise there shows as seams. The rest stay lossy.
        if name in large:
            encode = ['-vf', f'scale={large[name]}:-1', '-quality', '84', '-pix_fmt', 'yuva420p']
        elif name in stretched:
            encode = ['-lossless', '1', '-pix_fmt', 'bgra']
        else:
            encode = ['-quality', '90', '-pix_fmt', 'yuva420p']
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', str(source), '-c:v', 'libwebp', *encode,
                        str(out / f'{name}.webp')], check=True)
audio = out / 'audio'
audio.mkdir(exist_ok=True)
clips = [i.filename for i in archive.infolist() if i.filename.startswith('Ingredients/output/unity/audio/') and i.filename.endswith('.ogg')]
for clip in clips:
    (audio / pathlib.PurePosixPath(clip).name.replace(' ', '_')).write_bytes(archive.read(clip))
print(len(sprites), 'sprites and', len(clips), 'sounds written to', out)
