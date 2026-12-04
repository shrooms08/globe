// Every colour used by the app lives here. Values come from the design spec
// (design/Globe Visual Direction.dc.html: colorGroups, threeSpec, markerSpec) plus the "other" category
// added for the app (#AFC0FF).

export const theme = {
  // Background: radial gradient, centre -> middle -> edge. Stars are drawn in three.js (Planet.tsx).
  background: {
    skyGlow: "#1F3C8C", // gradient centre
    sky: "#12235E", // gradient middle
    deepSpace: "#070D2B", // gradient edge
    star: "#FFFFFF", // 70 points, 55–90% opacity
  },
  planet: {
    sea: {
      deep: "#2271D4", // open ocean, more than 6 mesh edges from land
      sea: "#2B87E3", // 2 to 6 edges out
      mid: "#3AA5EC", // one edge out
      shallows: "#4FC3EE", // faces touching land
      atmosphere: "#6FB6FF", // halo, additive
      rim: "#9FD4FF", // light added where faces turn away
    },
    land: {
      meadow: "#7CCB4F", // temperate land
      forest: "#3FA34D", // tropics and north
      sand: "#EBC96F", // deserts
      rock: "#A9927A", // mountain slopes
      snow: "#FFFFFF", // peaks
      ice: "#EAF3FA", // poles, Greenland
      selectedMix: "#FFFFFF", // selected land = category colour mixed 40% toward this
    },
    light: {
      sky: "#CFE0FF", // hemisphere light, from above
      ground: "#3A3F8F", // hemisphere light, from below
      key: "#FFF0D6", // upper right, in front
      fill: "#8FB4FF", // lower left
      back: "#A8D8FF", // behind, upper left
    },
    markerIcon: "#FFF4E0", // all icon objects
    markerInk: "#141B4D", // their dark details
  },
  // Marker categories. "other" groups tech, crypto and mentions.
  category: {
    politics: "#9B7BFF",
    sports: "#FF8A3D",
    weather: "#6FE0FF",
    economics: "#FFD23F",
    culture: "#FF6FB5",
    esports: "#FF4F64",
    other: "#AFC0FF",
  },
  text: {
    onDark: "#FFFFFF", // wordmark, chips
    onDarkQuiet: "#AFC0FF", // counts, quiet notes
    tagline: "#FFF4E0", // "Trade the world", with a hard navy edge below it
    hint: "#DCE4FF", // the hint, and where you are on phones
    upOnDark: "#3BE38A", // price changes on dark cards
    downOnDark: "#FF8A8D",
    ink: "#141B4D", // text on panels
    inkQuiet: "#5B6290", // meta on panels
    yes: "#0E7A3E", // on yesPill
    yesPill: "#DDF5E6",
    no: "#A92E33", // on noPill (app addition: the design shows no NO price pill; uses the Buy NO edge colour)
    noPill: "#FBE4E3", // app addition, light tint of Buy NO
    priceUp: "#BFF0D2", // flash on a price that rose
    priceDown: "#FBD9D7", // or fell
    link: "#2B5BD7", // on panels
    info: "#2B3576", // on surface.info
  },
  surface: {
    panel: "#FFF8EE", // side panel, labels
    panelShadow: "#0A1238", // hard shadow under the hover label
    card: "#FFFFFF", // rows, inputs
    rowShadow: "#E6DAC6", // hard shadow under market rows on the panel (02 Country open)
    hairline: "#EFE5D3", // borders on cream
    hairlineHover: "#E2D3BB", // market row under the pointer
    softButton: "#F1E8D8", // back, close, amounts; loading shapes on cream
    softButtonShine: "#F8F1E5", // the highlight crossing them
    chip: "#16245F",
    chipBorder: "#2A3C8A",
    chipHover: "#1A2A6A", // "What moved" cards
    chipQuiet: "#121C4E", // where you are, when browsing only
    hint: "#0F1B4F",
    hintBorder: "#22337A",
    cardHover: "#FBF5EA", // rows in the wallet menu
    walletOpen: "#1C2D72", // the wallet button while its menu is open
    primary: "#FFFFFF", // connect wallet
    primaryEdge: "#B9C3EE",
    navyButton: "#141B4D", // done
    navyButtonEdge: "#0A1238",
    buyYes: "#17994F",
    buyYesEdge: "#0E6B36",
    buyNo: "#E5484D",
    buyNoEdge: "#A92E33",
    buyNoOutline: "#C2343A",
    yesBorder: "#CFEBD9", // border of the unselected Buy YES button
    noBorder: "#F0D6D3", // and of Buy NO
    partial: "#FFB020", // the badge of a partly filled order
    partialEdge: "#C77F00",
    info: "#E9EEFF", // notes on the trade panel, and the badge of an order that didn't fill
    infoEdge: "#C5CFF3",
    progress: "#7F95E8", // the highlight crossing an order's current step
    avatarEdge: "#6D4FE0", // lower edge of the connected wallet's dot (03 Trade)
    live: "#3BE38A", // counter dot
    liveRing: "#1D4F57", // ring around the live dot (01 Home counter)
    counterSeparator: "#4A5BA8", // small dots between items, and borders under the pointer
  },
} as const;

export type MarkerCategory = keyof typeof theme.category;
