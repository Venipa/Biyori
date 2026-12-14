import { useTranslation } from "@biyori/translations/react";
import { useNavigate } from "@tanstack/react-router";
import { MenuIcon } from "lucide-react";
import { useEffect, useRef } from "react";
import { desktopRpc } from "@/desktop-rpc";
import type { AppMenu, AppMenuNode } from "@/lib/schemas/app-menu";
import { openServiceProfile, serviceLabel, useListServices } from "@/mainview/components/app/shell/account-avatar";
import {
	Menubar,
	MenubarCheckboxItem,
	MenubarContent,
	MenubarItem,
	MenubarMenu,
	MenubarRadioGroup,
	MenubarRadioItem,
	MenubarSeparator,
	MenubarShortcut,
	MenubarSub,
	MenubarSubContent,
	MenubarSubTrigger,
	MenubarTrigger,
} from "@/mainview/components/ui/menubar";
import { useTheme } from "@/mainview/lib/hooks/use-theme";
import { useAddLibraryFolder } from "@/mainview/lib/library-folder";
import { isMac } from "@/mainview/lib/platform";
import { useSelectedAnime } from "@/mainview/lib/selected-anime";
import { formatShortcut, SHORTCUTS } from "@/mainview/lib/shortcut";
import { setThemeMode } from "@/mainview/lib/theme";
import { useCheckForUpdates } from "@/mainview/lib/update-status";
import { trpc } from "@/mainview/trpc";

const DOCS_URL = "https://biyori.moe/docs";
const ISSUES_URL = "https://github.com/Venipa/biyori/issues";

/** A menu node plus what it does; `shortcut` is only a label in the in-app menu. */
type MenuNode =
	| (Extract<AppMenuNode, { type: "item" }> & { run: () => void; shortcut?: string })
	| (Extract<AppMenuNode, { type: "checkbox" | "radio" }> & { run: () => void })
	| { type: "separator" }
	| { type: "submenu"; label: string; items: MenuNode[] };

type MenuModel = { label: string; items: MenuNode[] }[];

function useAppMenuModel(): MenuModel {
	const { t } = useTranslation();
	const navigate = useNavigate();
	const utils = trpc.useUtils();
	const settingsQuery = trpc.settings.get.useQuery();
	const setSettings = trpc.settings.set.useMutation({
		onSuccess: (settings) => {
			utils.settings.get.setData(undefined, settings);
		},
	});
	const folders = settingsQuery.data?.libraryFolders ?? [];
	const addLibraryFolder = useAddLibraryFolder();
	const selected = useSelectedAnime();
	const scan = trpc.library.scan.useMutation();
	const scanAll = trpc.library.scanAll.useMutation();
	const playNext = trpc.library.playNext.useMutation();
	const playRandom = trpc.library.playRandom.useMutation();
	const [theme] = useTheme();
	const syncStatus = trpc.anilist.syncStatus.useQuery();
	const sync = trpc.anilist.sync.useMutation();
	const syncRunning = syncStatus.data?.phase === "running";
	const settings = settingsQuery.data;
	const { checking, checkForUpdates } = useCheckForUpdates();
	const account = trpc.account.status.useQuery().data;
	const listServices = useListServices();
	const toggleFullScreen = trpc.desktop.toggleFullScreen.useMutation();
	const zoom = settings?.uiZoom ?? 100;
	const setZoom = (percent: number) => void setSettings.mutateAsync({ uiZoom: Math.min(150, Math.max(75, percent)) });
	const openUrl = (url: string) => void desktopRpc.request.openExternal({ url });

	const themeItem = (value: "light" | "dark" | "system", label: string): MenuNode => ({
		type: "radio",
		id: `view.theme.${value}`,
		label,
		checked: theme === value,
		run: () => setThemeMode(value),
	});

	return [
		{
			label: t("shell.file"),
			items: [
				{ type: "item", id: "file.library", label: t("nav.storage"), enabled: true, run: () => void navigate({ to: "/app/library" }) },
				{
					type: "submenu",
					label: t("shell.libraryFolders"),
					items: [
						...folders.map(
							(folder): MenuNode => ({
								type: "item",
								id: `file.folder:${folder.path}`,
								label: folder.path,
								enabled: true,
								run: () => void desktopRpc.request.openPath({ path: folder.path }),
							}),
						),
						{ type: "separator" },
						{
							type: "item",
							id: "file.addFolder",
							label: t("shell.addNewFolder"),
							enabled: true,
							run: () => {
								window.setTimeout(() => {
									void addLibraryFolder.addFromPicker();
								}, 0);
							},
						},
					],
				},
				{ type: "item", id: "file.scan", label: t("shell.scanAvailableEpisodes"), enabled: true, run: () => void scan.mutateAsync() },
				{ type: "item", id: "file.scanAll", label: t("shell.scanLibraryFolders"), enabled: true, run: () => void scanAll.mutateAsync() },
				{ type: "separator" },
				{
					type: "item",
					id: "file.playNext",
					label: t("shell.playNextEpisode"),
					shortcut: formatShortcut(SHORTCUTS.playNext),
					enabled: Boolean(selected),
					run: () => {
						if (selected) {
							void playNext.mutateAsync({ animeId: selected.id, episodesWatched: selected.episodesWatched });
						}
					},
				},
				{
					type: "item",
					id: "file.playRandom",
					label: t("shell.playRandomEpisode"),
					shortcut: formatShortcut(SHORTCUTS.playRandom),
					enabled: Boolean(selected),
					run: () => {
						if (selected) {
							void playRandom.mutateAsync({ animeId: selected.id });
						}
					},
				},
				{ type: "separator" },
				{ type: "item", id: "file.exit", label: t("shell.exit"), enabled: true, run: () => void desktopRpc.request.quit({ force: true }) },
			],
		},
		{
			label: t("shell.list"),
			items: [
				{
					type: "item",
					id: "list.sync",
					label: t("shell.synchronizeList"),
					enabled: Boolean(account?.connected) && !syncRunning && !sync.isPending,
					run: () => void sync.mutateAsync(),
				},
				{
					type: "submenu",
					label: t("shell.switchListService"),
					items: listServices.rows.map(
						(row): MenuNode => ({
							type: "radio",
							id: `list.service.${row.service}`,
							label: row.state === "none" ? t("shell.connectService", { service: serviceLabel(row.service) }) : serviceLabel(row.service),
							checked: row.state === "active",
							run: () => listServices.choose(row),
						}),
					),
				},
				{
					type: "item",
					id: "list.profile",
					label: t("shell.openProfileOn", { service: serviceLabel(account?.service ?? "anilist") }),
					enabled: Boolean(account?.connected && account.username),
					run: () => {
						if (account?.username) {
							openServiceProfile(account.service, account.username, account.id);
						}
					},
				},
			],
		},
		{
			label: t("shell.view"),
			items: [
				{ type: "submenu", label: t("shell.themes"), items: [themeItem("light", t("shell.light")), themeItem("dark", t("shell.dark")), themeItem("system", t("shell.system"))] },
				{ type: "separator" },
				{ type: "item", id: "view.zoomIn", label: t("shell.zoomIn"), enabled: Boolean(settings) && zoom < 150, run: () => setZoom(zoom + 10) },
				{ type: "item", id: "view.zoomOut", label: t("shell.zoomOut"), enabled: Boolean(settings) && zoom > 75, run: () => setZoom(zoom - 10) },
				{ type: "item", id: "view.zoomReset", label: t("shell.actualSize"), enabled: Boolean(settings) && zoom !== 100, run: () => setZoom(100) },
				{ type: "separator" },
				{ type: "item", id: "view.fullScreen", label: t("shell.fullScreen"), shortcut: isMac ? undefined : "F11", enabled: true, run: () => void toggleFullScreen.mutateAsync() },
			],
		},
		{
			label: t("shell.tools"),
			items: [
				{
					type: "checkbox",
					id: "tools.recognition",
					label: t("shell.enableAnimeRecognition"),
					checked: settings?.enableRecognition ?? true,
					enabled: Boolean(settings),
					run: () => void setSettings.mutateAsync({ enableRecognition: !(settings?.enableRecognition ?? true) }),
				},
				{
					type: "checkbox",
					id: "tools.richPresence",
					label: t("shell.enableAutoSharing"),
					checked: settings?.updateRichPresence ?? true,
					enabled: Boolean(settings),
					run: () => void setSettings.mutateAsync({ updateRichPresence: !(settings?.updateRichPresence ?? true) }),
				},
				{ type: "separator" },
				{ type: "item", id: "tools.settings", label: t("shell.settings"), enabled: true, run: () => void navigate({ to: "/app/settings/services" }) },
			],
		},
		{
			label: t("shell.help"),
			items: [
				{ type: "item", id: "help.docs", label: t("shell.documentation"), enabled: true, run: () => openUrl(DOCS_URL) },
				{ type: "item", id: "help.issue", label: t("shell.reportIssue"), enabled: true, run: () => openUrl(ISSUES_URL) },
				{ type: "separator" },
				{ type: "item", id: "help.updates", label: t("shell.checkForUpdates"), enabled: !checking, run: checkForUpdates },
				{ type: "item", id: "help.about", label: t("shell.aboutBiyori"), enabled: true, run: () => void navigate({ to: "/app/about" }) },
			],
		},
	];
}

/** Strips the handlers for the main process and indexes them by id for its clicks. */
function toNative(nodes: MenuNode[], runs: Map<string, () => void>): AppMenuNode[] {
	return nodes.map((node): AppMenuNode => {
		if (node.type === "separator") {
			return node;
		}
		if (node.type === "submenu") {
			return { type: "submenu", label: node.label, items: toNative(node.items, runs) };
		}
		runs.set(node.id, node.run);
		if (node.type === "item") {
			return { type: "item", id: node.id, label: node.label, enabled: node.enabled };
		}
		if (node.type === "checkbox") {
			return { type: "checkbox", id: node.id, label: node.label, checked: node.checked, enabled: node.enabled };
		}
		return { type: "radio", id: node.id, label: node.label, checked: node.checked };
	});
}

/** macOS: the same menus in the system menu bar; renders nothing. */
function NativeAppMenu({ model }: { model: MenuModel }) {
	const setAppMenu = trpc.desktop.setAppMenu.useMutation();
	const runs = useRef(new Map<string, () => void>());
	const next = new Map<string, () => void>();
	const menus: AppMenu = model.map((menu) => ({ label: menu.label, items: toNative(menu.items, next) }));
	runs.current = next;
	const serialized = JSON.stringify(menus);
	const { mutate } = setAppMenu;
	useEffect(() => {
		mutate(JSON.parse(serialized) as AppMenu);
	}, [serialized, mutate]);
	useEffect(() => () => mutate(null), [mutate]);
	trpc.desktop.onAppMenuAction.useSubscription(undefined, {
		onData: (id) => runs.current.get(id)?.(),
	});
	return null;
}

function MenuNodeView({ node }: { node: MenuNode }) {
	switch (node.type) {
		case "separator":
			return <MenubarSeparator />;
		case "item":
			return (
				<MenubarItem disabled={!node.enabled} onClick={node.run}>
					{node.label}
					{node.shortcut ? <MenubarShortcut>{node.shortcut}</MenubarShortcut> : null}
				</MenubarItem>
			);
		case "checkbox":
			return (
				<MenubarCheckboxItem checked={node.checked} disabled={!node.enabled} onCheckedChange={node.run}>
					{node.label}
				</MenubarCheckboxItem>
			);
		case "radio":
			return <MenubarRadioItem value={node.id}>{node.label}</MenubarRadioItem>;
		case "submenu":
			return (
				<MenubarSub>
					<MenubarSubTrigger>{node.label}</MenubarSubTrigger>
					<MenubarSubContent>
						<MenuNodesView nodes={node.items} />
					</MenubarSubContent>
				</MenubarSub>
			);
	}
}

function MenuNodesView({ nodes }: { nodes: MenuNode[] }) {
	const radios = nodes.filter((node) => node.type === "radio");
	if (radios.length > 0 && radios.length === nodes.length) {
		return (
			<MenubarRadioGroup value={radios.find((node) => node.checked)?.id} onValueChange={(value) => radios.find((node) => node.id === value)?.run()}>
				{radios.map((node) => (
					<MenuNodeView key={node.id} node={node} />
				))}
			</MenubarRadioGroup>
		);
	}
	return nodes.map((node, index) => <MenuNodeView key={"id" in node ? node.id : `${node.type}-${index}`} node={node} />);
}

export function TopMenuBar() {
	const { t } = useTranslation();
	const model = useAppMenuModel();
	if (isMac) {
		return <NativeAppMenu model={model} />;
	}
	return (
		<div className='app-region-no-drag ml-3 flex h-full shrink-0 items-stretch'>
			{/* narrow window: the menus fold into one, so the title bar keeps room to drag */}
			<Menubar className='h-full gap-0 rounded-none border-none bg-transparent p-0 max-[900px]:hidden'>
				{model.map((menu) => (
					<MenubarMenu key={menu.label}>
						<MenubarTrigger>{menu.label}</MenubarTrigger>
						<MenubarContent>
							<MenuNodesView nodes={menu.items} />
						</MenubarContent>
					</MenubarMenu>
				))}
			</Menubar>
			<Menubar className='h-full gap-0 rounded-none border-none bg-transparent p-0 min-[900px]:hidden'>
				<MenubarMenu>
					<MenubarTrigger aria-label={t("shell.appMenu")}>
						<MenuIcon className='size-4' />
					</MenubarTrigger>
					<MenubarContent>
						{model.map((menu) => (
							<MenubarSub key={menu.label}>
								<MenubarSubTrigger>{menu.label}</MenubarSubTrigger>
								<MenubarSubContent>
									<MenuNodesView nodes={menu.items} />
								</MenubarSubContent>
							</MenubarSub>
						))}
					</MenubarContent>
				</MenubarMenu>
			</Menubar>
		</div>
	);
}
