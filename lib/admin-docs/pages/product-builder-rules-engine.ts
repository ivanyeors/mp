import type { PageGuide } from "../types";

const RULES_ENGINE = { label: "Rules Engine", href: "/settings/product-builder/rules-engine" };
const SAMPLE_GRAPH = "measurement-limits";

export const PRODUCT_BUILDER_RULES_ENGINE_PAGE_GUIDE: PageGuide = {
  slug: "product-builder-rules-engine",
  href: "/settings/product-builder/rules-engine",
  area: "Store",
  title: "Rules Engine",
  summary:
    "The rules that turn a customer's measurements and answers into a recommended size and Filling Template. Each of Premium Mpillow, Basic Mpillow and Mbolster has its own rule graph, drawn as boxes joined by lines.",
  updated: "23 December 2026",
  tour: {
    id: "product-builder-rules-engine-tour",
    path: "/settings/product-builder/rules-engine",
    scenario: SAMPLE_GRAPH,
    alt: "The Rules Engine: a row of menus at the top, Publish on the right, and the rule graph on a canvas below.",
    marks: [
      { find: "Product flow", label: "The product whose rules you are looking at. Press it to change product." },
      { find: "Palette", label: "Palette adds a new node to the graph." },
      { find: "Draft", label: "Draft is the copy you edit. Press it to look at a published version." },
      { find: "Graph", label: "Graph holds Fit view, Rearrange, Duplicate selected and Delete selected." },
      { find: "Publish", label: "Publish makes the draft the rules customers get." },
    ],
  },
  tasks: [
    {
      id: "open-graph",
      title: "Open a product's rule graph",
      summary: "Choose Premium Mpillow, Basic Mpillow or Mbolster and look around its rules.",
      steps: [
        { text: "Open Rules Engine. It opens on Premium Mpillow.", go: RULES_ENGINE },
        { text: "To change product, press the product's name at the top left and choose Premium Mpillow, Basic Mpillow or Mbolster." },
        { text: "Drag the canvas to move around. Press Graph, then Fit view, to see the whole graph again." },
        { text: "Press a node to open its settings in a small panel. Close the panel with the cross." },
      ],
    },
    {
      id: "change-rule",
      title: "Change a rule",
      summary: "Edit a node, such as the measurement bands that decide the size, or the Filling Template a size gets.",
      needs: "You need Rules Engine: make changes.",
      steps: [
        { text: "Open Rules Engine and choose the product.", go: RULES_ENGINE },
        {
          text: "Press the node you want to change. Its settings open in a panel.",
          shot: {
            id: "product-builder-rules-engine-change-rule",
            path: "/settings/product-builder/rules-engine",
            scenario: SAMPLE_GRAPH,
            alt: "A Range node selected on the canvas, with its size bands open in the Node panel.",
            clicks: ["Range"],
          },
        },
        {
          text: "On a Range node, set the Min and Max of each band and its Label. Use in or cm to choose the unit you type in, and + Add band for another band.",
        },
        { text: "On a Template node, choose the Size scope and the Filling Template. On a Template by size node, choose one template for each size." },
        { text: "Wait for Draft saved near the top. The draft saves by itself." },
        { text: "Customers still get the published rules. Test your change, then publish it." },
      ],
    },
    {
      id: "add-node",
      title: "Add a node and connect it",
      summary: "Add a new step to the graph and join it to the others.",
      needs: "You need Rules Engine: make changes.",
      steps: [
        {
          text: "Press Palette and choose a node. Logic holds Input, Range, Match and Combine. Outputs holds Size, Template, Template by size, Tier and Fallback. Routing holds Flow route.",
          go: RULES_ENGINE,
          shot: {
            id: "product-builder-rules-engine-add-node",
            path: "/settings/product-builder/rules-engine",
            scenario: SAMPLE_GRAPH,
            alt: "The Palette menu open, listing the nodes under Logic, Outputs and Routing.",
            clicks: ["Palette"],
          },
        },
        { text: "The new node appears on the canvas, selected. Fill in its settings in the panel." },
        { text: "Drag from a handle on one node to a handle on the next to join them. Only nodes that fit together can be joined." },
        { text: "Press Graph, then Rearrange, to tidy the layout." },
        { text: "To remove a node, press it, then press Graph and Delete selected. Duplicate selected makes a copy instead." },
      ],
    },
    {
      id: "simulate",
      title: "Test the rules with sample answers",
      summary: "Type a customer's measurements and answers and see what the graph recommends. Nothing is saved.",
      steps: [
        {
          text: "Press Simulate in the bar at the bottom of the screen.",
          go: RULES_ENGINE,
          shot: {
            id: "product-builder-rules-engine-simulate",
            path: "/settings/product-builder/rules-engine",
            scenario: SAMPLE_GRAPH,
            alt: "The Simulate panel, with fields for measurements in inches and answers, and the Simulate button.",
            clicks: ["Simulate"],
          },
        },
        { text: "Type the measurements, in inches, and choose the answers." },
        { text: "Press Simulate. The result shows the Size, Template, Tier and Flow route, and the path those answers take lights up on the canvas." },
        { text: "If it says the Fallback answered, no rule matched those answers." },
        { text: "After you change the answers or the graph, press Simulate again. The old result is greyed out until you do." },
      ],
    },
    {
      id: "publish",
      title: "Publish the draft",
      summary: "Make the draft the rules customers get from now on.",
      needs: "You need Rules Engine: make changes.",
      steps: [
        { text: "Open Rules Engine and choose the product.", go: RULES_ENGINE },
        { text: "Press Publish at the top right." },
        { text: "If a panel named Can't publish yet opens, it lists each problem. Press a node's name in the list to go to it." },
        { text: "Fix the problems, then press Publish again." },
        { text: "A message such as Published v5 confirms it. That version is now the one customers get." },
      ],
    },
    {
      id: "restore-version",
      title: "Go back to an earlier version",
      summary: "Look at a published version, and bring it back if the newer rules were a mistake.",
      needs: "You need Rules Engine: make changes.",
      steps: [
        { text: "Open Rules Engine and choose the product.", go: RULES_ENGINE },
        { text: "Press Draft at the top and choose a version, such as v4. Each shows the date it was published." },
        { text: "The graph now shows that version and reads Read-only. You can look but not change it." },
        { text: "Press Restore to draft. That version replaces your draft." },
        { text: "Press Publish to make it the rules customers get. Restoring alone changes nothing for customers." },
      ],
    },
  ],
  goodToKnow: [
    "Only the published version is used for customers. Changes to the draft do nothing until you press Publish.",
    "Publish is refused while the graph has a problem, such as bands with a gap or an overlap, or a Fallback that cannot be reached.",
    "A published version can't be edited. To undo a change, restore an earlier version to the draft and publish again.",
    "The lowest Min and the highest Max on a Range node also limit what a customer can type in the customisation. Anything outside is refused.",
    "A recommendation is advice. Staff still assign the Filling Template on the Result.",
    "Each Result keeps a record of the version that made its recommendation.",
  ],
  related: ["inventory-configure", "results", "products"],
  keywords: ["recommendation", "rule graph", "size bands", "filling template", "nodes", "simulate", "versions"],
};
