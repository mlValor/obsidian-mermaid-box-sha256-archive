export type LanguageSetting = "auto" | "en" | "zh";
export type PluginLanguage = "en" | "zh";

export interface PluginStrings {
  ribbonTooltip: string;
  commandShowStatus: string;
  activeNotice: (mermaidVersion: string) => string;
  disabledNotice: string;
  settingsHeading: string;
  rendererSummary: (mermaidVersion: string) => string;
  rendererSummaryDisabled: string;
  rendererSwitchHint: string;
  useOfficialRendererName: string;
  useOfficialRendererDesc: string;
  visualEditorEnabledName: string;
  visualEditorEnabledDesc: string;
  colorThemeName: string;
  colorThemeDesc: string;
  colorThemeObsidian: string;
  colorThemeOfficial: string;
  colorThemeLight: string;
  colorThemeDark: string;
  colorThemeForest: string;
  colorThemeNeutral: string;
  colorThemeBase: string;
  visualModeTitle: string;
  languageName: string;
  languageDesc: string;
  languageAuto: string;
  languageEnglish: string;
  languageChinese: string;
  showStartupNoticeName: string;
  showStartupNoticeDesc: string;
  renderErrorTitle: string;
  emptyDiagramError: string;
  viewerLabel: string;
  viewerViewportLabel: string;
  viewerToolbarLabel: string;
  viewerToolbarToggleLabel: string;
  viewerVisualModeLabel: string;
  viewerInteractionEnableLabel: string;
  viewerInteractionDisableLabel: string;
  viewerZoomInLabel: string;
  viewerZoomOutLabel: string;
  viewerFitWidthLabel: string;
  viewerActualSizeLabel: string;
  viewerCopySourceLabel: string;
  viewerExportMenuLabel: string;
  viewerExportSvgLabel: string;
  viewerExportPngLabel: string;
  viewerExportPngScaleLabel: (scale: number) => string;
  viewerExportPngActionLabel: string;
  viewerOpenSourceLabel: string;
  viewerVisualModeUnavailable: string;
  viewerCopySuccess: string;
  viewerCopyFailed: string;
  viewerExportSvgSuccess: string;
  viewerExportSvgFailed: string;
  viewerExportPngSuccess: (scale: number) => string;
  viewerExportPngFailed: string;
  viewerOpenSourceFailed: string;
  viewerSourceLocationUnavailable: string;
  viewerZoomStatus: (percent: number) => string;
  viewerCanvasStatus: (
    percent: number,
    fitMode: "default" | "actual" | "fit-width" | "manual"
  ) => string;
  visualEditorEdit: string;
  visualEditorStop: string;
  visualEditorCreate: string;
  visualEditorUndo: string;
  visualEditorRedo: string;
  visualEditorSave: string;
  visualEditorCancel: string;
  visualEditorDiscard: string;
  visualEditorContinue: string;
  visualEditorSource: string;
  visualEditorInspector: string;
  visualEditorNoSelection: string;
  visualEditorGraph: string;
  visualEditorNode: string;
  visualEditorEdge: string;
  visualEditorGroup: string;
  visualEditorLabel: string;
  visualEditorShape: string;
  visualEditorDirection: string;
  visualEditorId: string;
  visualEditorStroke: string;
  visualEditorStartMarker: string;
  visualEditorEndMarker: string;
  visualEditorFrom: string;
  visualEditorTo: string;
  visualEditorTitle: string;
  visualEditorMembers: string;
  visualEditorAddMember: string;
  visualEditorRemoveMember: string;
  visualEditorDelete: string;
  visualEditorReverse: string;
  visualEditorCreateNode: string;
  visualEditorCreateGroup: string;
  visualEditorCreateEdge: string;
  visualEditorSelectTarget: string;
  visualEditorAddNodeTitle: string;
  visualEditorAddGroupTitle: string;
  visualEditorAddEdgeTitle: string;
  visualEditorEditUnavailable: string;
  visualEditorReadOnly: string;
  visualEditorUnsavedTitle: string;
  visualEditorUnsavedBody: string;
  visualEditorConflictTitle: string;
  visualEditorConflictBody: string;
  visualEditorReload: string;
  visualEditorCopyDraft: string;
  visualEditorSaveSuccess: string;
  visualEditorSaveFailed: string;
  visualEditorDirty: string;
  visualEditorClean: string;
  visualEditorEditing: string;
  visualEditorDiscarded: string;
  visualEditorOpenSource: string;
  visualEditorSelectedCount: (count: number) => string;
  visualEditorDeletionImpact: (nodes: number, edges: number) => string;
  visualEditorDeleteGroupConfirm: (title: string) => string;
  visualEditorMultiHint: string;
  visualEditorDeleteSelected: string;
  visualEditorCreateGroupFromSelection: string;
  visualEditorGroupSelectionUnsupported: string;
  visualEditorCopySource: string;
  visualEditorEditLimitExceeded: string;
  visualEditorLargeDiagramHint: string;
  visualEditorShapeRectangle: string;
  visualEditorShapeRounded: string;
  visualEditorShapeStadium: string;
  visualEditorShapeSubroutine: string;
  visualEditorShapeCylinder: string;
  visualEditorShapeCircle: string;
  visualEditorShapeDoubleCircle: string;
  visualEditorShapeAsymmetric: string;
  visualEditorShapeDiamond: string;
  visualEditorShapeHexagon: string;
  visualEditorShapeParallelogramRight: string;
  visualEditorShapeParallelogramLeft: string;
  visualEditorShapeTrapezoid: string;
  visualEditorShapeTrapezoidInverted: string;
  visualEditorStrokeNormal: string;
  visualEditorStrokeDotted: string;
  visualEditorStrokeThick: string;
  visualEditorMarkerNone: string;
  visualEditorMarkerArrow: string;
  visualEditorMarkerCircle: string;
  visualEditorMarkerCross: string;
}

export const strings: Record<PluginLanguage, PluginStrings> = {
  en: {
    ribbonTooltip: "Mermaid Box: show renderer status",
    commandShowStatus: "Show renderer status",
    activeNotice: (version) =>
      `Mermaid Box is active. Notes are using the bundled official Mermaid ${version}.`,
    disabledNotice:
      "Mermaid Box is disabled. Obsidian is using its built-in Mermaid renderer.",
    settingsHeading: "Mermaid Box settings",
    rendererSummary: (version) =>
      `Global renderer: bundled official Mermaid ${version}`,
    rendererSummaryDisabled: "Global renderer: Obsidian built-in Mermaid",
    rendererSwitchHint:
      "The switch redraws open notes immediately. The status above shows the selected mode.",
    useOfficialRendererName: "Use bundled official Mermaid renderer globally",
    useOfficialRendererDesc:
      "Render standard Mermaid code blocks with the bundled official Mermaid package in reading view and live preview. Turn off to restore Obsidian's built-in renderer.",
    visualEditorEnabledName: "Enable Visual Mode diagram editing",
    visualEditorEnabledDesc:
      "Show the edit action inside Visual Mode. Turning it off preserves the read-only viewer, zoom, copy, and export tools.",
    colorThemeName: "Diagram colors",
    colorThemeDesc:
      "Follow Obsidian uses the current app palette. Official Mermaid default keeps Mermaid 12.4's per-diagram defaults and switches to its official dark palette in dark mode. The other choices force a specific built-in Mermaid theme.",
    colorThemeObsidian: "Follow Obsidian",
    colorThemeOfficial: "Official Mermaid default (auto light/dark)",
    colorThemeLight: "Mermaid light (Default)",
    colorThemeDark: "Mermaid dark",
    colorThemeForest: "Mermaid Forest",
    colorThemeNeutral: "Mermaid Neutral",
    colorThemeBase: "Mermaid Base",
    visualModeTitle: "Mermaid Box Visual Mode",
    languageName: "Language",
    languageDesc:
      'Choose the plugin language. "Follow Obsidian" uses the current app language.',
    languageAuto: "Follow Obsidian",
    languageEnglish: "English",
    languageChinese: "中文",
    showStartupNoticeName: "Show startup notice",
    showStartupNoticeDesc: "Display a notice when Mermaid Box is loaded.",
    renderErrorTitle: "Mermaid render error",
    emptyDiagramError: "The Mermaid code block is empty.",
    viewerLabel: "Mermaid diagram viewer",
    viewerViewportLabel: "Mermaid diagram canvas",
    viewerToolbarLabel: "Diagram controls",
    viewerToolbarToggleLabel: "Show or hide diagram controls",
    viewerVisualModeLabel: "Enlarge Mermaid diagram",
    viewerInteractionEnableLabel: "Enable diagram pan and zoom",
    viewerInteractionDisableLabel: "Disable diagram pan and zoom",
    viewerZoomInLabel: "Zoom in",
    viewerZoomOutLabel: "Zoom out",
    viewerFitWidthLabel: "Fit diagram to width",
    viewerActualSizeLabel: "Show diagram at actual size",
    viewerCopySourceLabel: "Copy Mermaid source",
    viewerExportMenuLabel: "Export diagram",
    viewerExportSvgLabel: "Export SVG",
    viewerExportPngLabel: "PNG export options",
    viewerExportPngScaleLabel: (scale) => `Export scale: ${scale}×`,
    viewerExportPngActionLabel: "Export PNG",
    viewerOpenSourceLabel: "Open Mermaid source editor",
    viewerVisualModeUnavailable: "Could not open the enlarged Mermaid view.",
    viewerCopySuccess: "Mermaid source copied.",
    viewerCopyFailed: "Could not copy Mermaid source.",
    viewerExportSvgSuccess: "SVG exported.",
    viewerExportSvgFailed: "Could not export SVG.",
    viewerExportPngSuccess: (scale) => `PNG exported at ${scale}×.`,
    viewerExportPngFailed: "Could not export PNG.",
    viewerOpenSourceFailed: "Could not open the Mermaid source editor.",
    viewerSourceLocationUnavailable:
      "The Mermaid source location is unavailable. Select the code block manually in source mode.",
    viewerZoomStatus: (percent) => `Zoom ${percent}%`,
    viewerCanvasStatus: (percent, fitMode) =>
      `Mermaid diagram canvas, ${percent}% zoom, ${
        fitMode === "default"
          ? "Mermaid default"
          : fitMode === "actual"
          ? "actual size"
          : fitMode === "fit-width"
            ? "fit width"
            : "manual view"
      }`,
    visualEditorEdit: "Edit diagram",
    visualEditorStop: "Finish editing",
    visualEditorCreate: "Create",
    visualEditorUndo: "Undo",
    visualEditorRedo: "Redo",
    visualEditorSave: "Save changes",
    visualEditorCancel: "Cancel editing",
    visualEditorDiscard: "Discard changes",
    visualEditorContinue: "Continue editing",
    visualEditorSource: "Working source",
    visualEditorInspector: "Element inspector",
    visualEditorNoSelection: "Select a node, edge, or group to inspect it.",
    visualEditorGraph: "Diagram",
    visualEditorNode: "Node",
    visualEditorEdge: "Edge",
    visualEditorGroup: "Group",
    visualEditorLabel: "Label",
    visualEditorShape: "Shape",
    visualEditorDirection: "Direction",
    visualEditorId: "ID",
    visualEditorStroke: "Line style",
    visualEditorStartMarker: "Start marker",
    visualEditorEndMarker: "End marker",
    visualEditorFrom: "From",
    visualEditorTo: "To",
    visualEditorTitle: "Title",
    visualEditorMembers: "Members",
    visualEditorAddMember: "Add member",
    visualEditorRemoveMember: "Remove member",
    visualEditorDelete: "Delete",
    visualEditorReverse: "Reverse",
    visualEditorCreateNode: "New node",
    visualEditorCreateGroup: "New group",
    visualEditorCreateEdge: "New edge",
    visualEditorSelectTarget: "Select target node",
    visualEditorAddNodeTitle: "Create node",
    visualEditorAddGroupTitle: "Create group",
    visualEditorAddEdgeTitle: "Create edge",
    visualEditorEditUnavailable: "This diagram is not fully editable.",
    visualEditorReadOnly: "Read-only",
    visualEditorUnsavedTitle: "Unsaved diagram changes",
    visualEditorUnsavedBody:
      "Choose whether to save your work, discard it, or continue editing.",
    visualEditorConflictTitle: "Source changed outside the editor",
    visualEditorConflictBody:
      "Reload the current source or copy your working draft. The original source will not be overwritten.",
    visualEditorReload: "Reload source",
    visualEditorCopyDraft: "Copy draft",
    visualEditorSaveSuccess: "Diagram saved.",
    visualEditorSaveFailed: "Could not save the diagram.",
    visualEditorDirty: "Unsaved changes",
    visualEditorClean: "Saved",
    visualEditorEditing: "Editing diagram",
    visualEditorDiscarded: "Diagram changes discarded.",
    visualEditorOpenSource: "Open native source editor",
    visualEditorSelectedCount: (count) => `${count} selected`,
    visualEditorDeletionImpact: (nodes, edges) =>
      `Delete ${nodes} node(s) and ${edges} connected edge(s)?`,
    visualEditorDeleteGroupConfirm: (title) =>
      `Delete group "${title}" but keep its nodes and edges?`,
    visualEditorMultiHint:
      "Shift-click nodes and edges to select several items.",
    visualEditorDeleteSelected: "Delete selected",
    visualEditorCreateGroupFromSelection: "Create group from selection",
    visualEditorGroupSelectionUnsupported:
      "Only nodes outside an existing group can be moved into a new group.",
    visualEditorCopySource: "Copy working source",
    visualEditorEditLimitExceeded:
      "This diagram is too large for safe structural editing in this version.",
    visualEditorLargeDiagramHint:
      "Large diagram mode is active. Selection remains available, but connection anchors are disabled.",
    visualEditorShapeRectangle: "Rectangle",
    visualEditorShapeRounded: "Rounded rectangle",
    visualEditorShapeStadium: "Stadium",
    visualEditorShapeSubroutine: "Subroutine",
    visualEditorShapeCylinder: "Database",
    visualEditorShapeCircle: "Circle",
    visualEditorShapeDoubleCircle: "Double circle",
    visualEditorShapeAsymmetric: "Asymmetric",
    visualEditorShapeDiamond: "Decision",
    visualEditorShapeHexagon: "Hexagon",
    visualEditorShapeParallelogramRight: "Parallelogram right",
    visualEditorShapeParallelogramLeft: "Parallelogram left",
    visualEditorShapeTrapezoid: "Trapezoid",
    visualEditorShapeTrapezoidInverted: "Inverted trapezoid",
    visualEditorStrokeNormal: "Solid",
    visualEditorStrokeDotted: "Dotted",
    visualEditorStrokeThick: "Thick",
    visualEditorMarkerNone: "None",
    visualEditorMarkerArrow: "Arrow",
    visualEditorMarkerCircle: "Circle",
    visualEditorMarkerCross: "Cross"
  },
  zh: {
    ribbonTooltip: "Mermaid Box：查看渲染器状态",
    commandShowStatus: "查看渲染器状态",
    activeNotice: (version) =>
      `Mermaid Box 已启用。笔记当前使用插件内置的官方 Mermaid ${version}。`,
    disabledNotice:
      "Mermaid Box 已关闭。Obsidian 当前使用自带的 Mermaid 渲染器。",
    settingsHeading: "Mermaid Box 设置",
    rendererSummary: (version) =>
      `全局渲染器：插件内置官方 Mermaid ${version}`,
    rendererSummaryDisabled: "全局渲染器：Obsidian 自带 Mermaid",
    rendererSwitchHint: "切换开关会立即重绘已打开的笔记，上方状态会同步更新。",
    useOfficialRendererName: "全局使用插件内置的官方 Mermaid 渲染器",
    useOfficialRendererDesc:
      "在阅读视图和实时预览中，用插件打包的官方 Mermaid 渲染标准 Mermaid 代码块。关闭后会恢复 Obsidian 自带的渲染器。",
    visualEditorEnabledName: "启用 Visual Mode 图表编辑",
    visualEditorEnabledDesc:
      "在 Visual Mode 中显示编辑入口。关闭后仍保留只读查看、缩放、复制和导出功能。",
    colorThemeName: "图表配色",
    colorThemeDesc:
      "跟随 Obsidian 会使用当前软件主题的调色板；官方 Mermaid 默认保留 Mermaid 12.4 各图表类型的官方默认配色，并在暗色模式下切换到官方深色主题；其他选项会强制使用指定的 Mermaid 内置主题。",
    colorThemeObsidian: "跟随 Obsidian",
    colorThemeOfficial: "官方 Mermaid 默认（自动明暗）",
    colorThemeLight: "Mermaid 浅色（Default）",
    colorThemeDark: "Mermaid 深色",
    colorThemeForest: "Mermaid Forest",
    colorThemeNeutral: "Mermaid Neutral",
    colorThemeBase: "Mermaid Base",
    visualModeTitle: "Mermaid Box 放大视图",
    languageName: "语言",
    languageDesc:
      "选择插件界面语言。“跟随 Obsidian”会使用软件当前语言。",
    languageAuto: "跟随 Obsidian",
    languageEnglish: "English",
    languageChinese: "中文",
    showStartupNoticeName: "启动时显示提示",
    showStartupNoticeDesc: "Mermaid Box 加载时显示一条提示。",
    renderErrorTitle: "Mermaid 渲染错误",
    emptyDiagramError: "Mermaid 代码块内容为空。",
    viewerLabel: "Mermaid 图表查看器",
    viewerViewportLabel: "Mermaid 图表画布",
    viewerToolbarLabel: "图表控制",
    viewerToolbarToggleLabel: "显示或隐藏图表控制",
    viewerVisualModeLabel: "放大 Mermaid 图表",
    viewerInteractionEnableLabel: "开启画布平移与缩放",
    viewerInteractionDisableLabel: "关闭画布平移与缩放",
    viewerZoomInLabel: "放大图表",
    viewerZoomOutLabel: "缩小图表",
    viewerFitWidthLabel: "适配图表宽度",
    viewerActualSizeLabel: "按实际大小显示图表",
    viewerCopySourceLabel: "复制 Mermaid 源码",
    viewerExportMenuLabel: "导出图表",
    viewerExportSvgLabel: "导出 SVG",
    viewerExportPngLabel: "PNG 导出选项",
    viewerExportPngScaleLabel: (scale) => `导出倍率：${scale}×`,
    viewerExportPngActionLabel: "导出 PNG",
    viewerOpenSourceLabel: "打开 Mermaid 源码编辑器",
    viewerVisualModeUnavailable: "无法打开 Mermaid 放大视图。",
    viewerCopySuccess: "已复制 Mermaid 源码。",
    viewerCopyFailed: "无法复制 Mermaid 源码。",
    viewerExportSvgSuccess: "SVG 已导出。",
    viewerExportSvgFailed: "无法导出 SVG。",
    viewerExportPngSuccess: (scale) => `已按 ${scale}× 导出 PNG。`,
    viewerExportPngFailed: "无法导出 PNG。",
    viewerOpenSourceFailed: "无法打开 Mermaid 源码编辑器。",
    viewerSourceLocationUnavailable:
      "无法定位 Mermaid 源码，请在源码模式中手动选择代码块。",
    viewerZoomStatus: (percent) => `缩放 ${percent}%`,
    viewerCanvasStatus: (percent, fitMode) =>
      `Mermaid 图表画布，缩放 ${percent}%，${
        fitMode === "default"
          ? "Mermaid 默认"
          : fitMode === "actual"
          ? "实际大小"
          : fitMode === "fit-width"
            ? "适配宽度"
            : "手动视图"
      }`,
    visualEditorEdit: "编辑图表",
    visualEditorStop: "结束编辑",
    visualEditorCreate: "创建",
    visualEditorUndo: "撤销",
    visualEditorRedo: "重做",
    visualEditorSave: "保存修改",
    visualEditorCancel: "取消编辑",
    visualEditorDiscard: "放弃修改",
    visualEditorContinue: "继续编辑",
    visualEditorSource: "当前源码",
    visualEditorInspector: "元素检查器",
    visualEditorNoSelection: "选择一个节点、连线或分组以查看属性。",
    visualEditorGraph: "图表",
    visualEditorNode: "节点",
    visualEditorEdge: "连线",
    visualEditorGroup: "分组",
    visualEditorLabel: "标签",
    visualEditorShape: "形状",
    visualEditorDirection: "方向",
    visualEditorId: "ID",
    visualEditorStroke: "线型",
    visualEditorStartMarker: "起点",
    visualEditorEndMarker: "终点",
    visualEditorFrom: "起点节点",
    visualEditorTo: "终点节点",
    visualEditorTitle: "标题",
    visualEditorMembers: "成员",
    visualEditorAddMember: "添加成员",
    visualEditorRemoveMember: "移除成员",
    visualEditorDelete: "删除",
    visualEditorReverse: "反向",
    visualEditorCreateNode: "新建节点",
    visualEditorCreateGroup: "新建分组",
    visualEditorCreateEdge: "新建连线",
    visualEditorSelectTarget: "选择目标节点",
    visualEditorAddNodeTitle: "创建节点",
    visualEditorAddGroupTitle: "创建分组",
    visualEditorAddEdgeTitle: "创建连线",
    visualEditorEditUnavailable: "此图表不满足完整可视化编辑条件。",
    visualEditorReadOnly: "只读",
    visualEditorUnsavedTitle: "有未保存的图表修改",
    visualEditorUnsavedBody: "请选择保存、放弃修改或继续编辑。",
    visualEditorConflictTitle: "源码已在编辑器外发生变化",
    visualEditorConflictBody:
      "可以重新加载当前源码或复制工作草稿；不会强制覆盖原文。",
    visualEditorReload: "重新加载源码",
    visualEditorCopyDraft: "复制草稿",
    visualEditorSaveSuccess: "图表已保存。",
    visualEditorSaveFailed: "无法保存图表。",
    visualEditorDirty: "有未保存修改",
    visualEditorClean: "已保存",
    visualEditorEditing: "正在编辑图表",
    visualEditorDiscarded: "已放弃图表修改。",
    visualEditorOpenSource: "打开原生源码编辑器",
    visualEditorSelectedCount: (count) => `已选择 ${count} 项`,
    visualEditorDeletionImpact: (nodes, edges) =>
      `删除 ${nodes} 个节点和 ${edges} 条关联连线？`,
    visualEditorDeleteGroupConfirm: (title) =>
      `删除分组“${title}”并保留其中的节点和连线？`,
    visualEditorMultiHint: "按住 Shift 点击节点和连线，可多选项目。",
    visualEditorDeleteSelected: "删除所选项目",
    visualEditorCreateGroupFromSelection: "从所选节点创建分组",
    visualEditorGroupSelectionUnsupported:
      "只有尚未位于现有分组中的节点才能移入新分组。",
    visualEditorCopySource: "复制当前源码",
    visualEditorEditLimitExceeded:
      "图表规模超过当前版本可安全结构化编辑的上限。",
    visualEditorLargeDiagramHint:
      "已启用大图模式：仍可选择元素，但为避免卡顿已关闭连线锚点。",
    visualEditorShapeRectangle: "矩形",
    visualEditorShapeRounded: "圆角矩形",
    visualEditorShapeStadium: "体育场形",
    visualEditorShapeSubroutine: "子程序",
    visualEditorShapeCylinder: "数据库",
    visualEditorShapeCircle: "圆形",
    visualEditorShapeDoubleCircle: "双圆",
    visualEditorShapeAsymmetric: "不对称形",
    visualEditorShapeDiamond: "判断菱形",
    visualEditorShapeHexagon: "六边形",
    visualEditorShapeParallelogramRight: "右平行四边形",
    visualEditorShapeParallelogramLeft: "左平行四边形",
    visualEditorShapeTrapezoid: "梯形",
    visualEditorShapeTrapezoidInverted: "反梯形",
    visualEditorStrokeNormal: "实线",
    visualEditorStrokeDotted: "虚线",
    visualEditorStrokeThick: "粗线",
    visualEditorMarkerNone: "无",
    visualEditorMarkerArrow: "箭头",
    visualEditorMarkerCircle: "圆点",
    visualEditorMarkerCross: "交叉"
  }
};
