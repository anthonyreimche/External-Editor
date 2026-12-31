//#region src/prefs.ts
var e = {
	editors: [],
	colorSpace: "srgb",
	place: "beside",
	subfolder: "Edits",
	suffix: "-Edit",
	stack: !0,
	cover: "result",
	fallbackFolder: null
}, t = [
	"srgb",
	"display-p3",
	"adobe-rgb",
	"prophoto-rgb"
], n = [
	"edited",
	"original",
	"both"
], r = (e) => typeof e == "object" && e ? e : null, i = (e) => typeof e == "string" ? e : "";
function a(e) {
	let t = r(e);
	return !t || !i(t.id) || !i(t.token) ? null : {
		id: i(t.id),
		name: i(t.name) || i(t.path),
		token: i(t.token),
		path: i(t.path),
		send: n.find((e) => e === t.send) ?? "edited"
	};
}
var o = {
	editors: (e) => Array.isArray(e) ? e.map(a).filter((e) => e !== null) : [],
	colorSpace: (n) => t.find((e) => e === n) ?? e.colorSpace,
	place: (e) => e === "subfolder" ? "subfolder" : "beside",
	subfolder: (e) => i(e),
	suffix: (e) => i(e),
	stack: (e) => e !== !1,
	cover: (e) => e === "original" ? "original" : "result",
	fallbackFolder: (e) => {
		let t = r(e);
		return t && i(t.token) ? {
			token: i(t.token),
			path: i(t.path)
		} : null;
	}
};
function s(t, n) {
	return o[n](t.get(n, e[n]));
}
function c(e, t, n) {
	e.set(t, n);
}
function l(e) {
	return e.replace(/\.(exe|com|app)$/i, "") || e;
}
//#endregion
//#region src/lock.ts
var u = (e) => `external-editor:${e}`;
async function d(e, t) {
	return navigator.locks.request(u(e), t);
}
async function f(e, t) {
	await navigator.locks.request(u(e), { ifAvailable: !0 }, async (e) => {
		e && await t();
	});
}
//#endregion
//#region src/names.ts
var p = /[<>:"|?*\\/\u0000-\u001f]/g;
function m(e) {
	let t = e.lastIndexOf(".");
	return t > 0 ? {
		base: e.slice(0, t),
		ext: e.slice(t)
	} : {
		base: e,
		ext: ""
	};
}
function h(e, t) {
	return e.replace(p, "").replace(/[. ]+$/, "") || t;
}
function g(e, t) {
	return e.replace(p, "").replace(/^[. ]+|[. ]+$/g, "") || t;
}
var _ = (e, t) => e.localeCompare(t, void 0, { sensitivity: "accent" }) === 0;
function v(e, t) {
	let { base: n } = m(e), r = n.replace(/-\d+$/, "");
	for (let e of [n, r]) {
		let n = e.length - t.length;
		if (n > 0 && _(e.slice(n), t)) return e;
	}
	return n + t;
}
function y(e, t) {
	return t === 1 ? e : `${e}-${t}`;
}
function b(e, t) {
	let n = m(t).base;
	return _(m(e).base.slice(0, n.length), n);
}
function x(e, t) {
	return _(m(e).base, m(t).base);
}
var S = (e) => /^(?:[A-Za-z]:|[\\/]{2})/.test(e);
function C(e, t) {
	let n = `${e.replace(/[/\\]+$/, "")}/${t}`;
	return S(n) ? n.replace(/\//g, "\\") : n;
}
function w(e, t) {
	let n = (e) => e.replace(/[/\\]+/g, "/").replace(/\/$/, ""), [r, i] = [n(e), n(t)], a = (t) => S(e) ? t.toLowerCase() : t;
	return a(i) === a(r) ? "" : a(i).startsWith(`${a(r)}/`) ? i.slice(r.length + 1) : null;
}
var T = (e, t) => e ? `${e}/${t}` : t;
//#endregion
//#region src/library.ts
function E(e) {
	let { root: t, tree: n, opening: r, importTotal: i } = e.stores.useProjectStore.getState();
	return !t || !n || r || i > 0 ? null : {
		root: t,
		path: e.project.pathOf(t) ?? t.name
	};
}
var D = (e) => e.stores.useCatalogStore.getState().photos;
function O(e, t) {
	let n = t.toLowerCase();
	return D(e).find((e) => !e.copyOf && e.relPath.toLowerCase() === n);
}
async function k(e, t, n) {
	try {
		if (n.kind === "kept") {
			let t = await e.project.openKeptDirectory(n.token);
			return "folder" in t ? t.folder : null;
		}
		let r = t.root;
		for (let e of n.folder.split("/").filter(Boolean)) r = await r.getDirectoryHandle(e);
		return r;
	} catch {
		return null;
	}
}
function A(e, t, n) {
	return C(e.project.pathOf(t) ?? "", n);
}
var j = (e, t) => e.kind === "project" ? T(e.folder, t) : null;
async function ee(e, t, n) {
	if (!D(e).some((e) => e.id === t)) return !1;
	let r = e.catalog.stackOf(t);
	if (r?.ids.includes(n)) return !0;
	let i = s(e.settings, "cover") === "result" ? n : r?.cover ?? t;
	return await e.catalog.setStack([...r?.ids ?? [t], n], { cover: i }), !0;
}
//#endregion
//#region src/send.ts
var M = "external-editor", N = 2, P = class extends Error {};
async function F(e) {
	let t = s(e.settings, "fallbackFolder"), n = await e.project.pickKeptDirectory(M, t?.token ?? null);
	return n ? (c(e.settings, "fallbackFolder", {
		token: n.token,
		path: e.project.pathOf(n.folder) ?? n.folder.name
	}), t && t.token !== n.token && await e.project.forgetKeptDirectory(t.token), !0) : !1;
}
function te(t, n) {
	let r = t.i18n.t, i = new AbortController(), a = (e) => t.ui.notify(e);
	async function o(n, r) {
		if (await t.commands.canSaveBeside(r) === null) {
			let i = r.folder;
			if (s(t.settings, "place") === "subfolder") {
				let r = g(s(t.settings, "subfolder"), e.subfolder);
				i.split("/").pop()?.toLowerCase() !== r.toLowerCase() && (await (await k(t, n, {
					kind: "project",
					folder: i
				}))?.getDirectoryHandle(r, { create: !0 }), i = T(i, r));
			}
			let a = {
				kind: "project",
				folder: i
			}, o = await k(t, n, a);
			if (o) return {
				where: a,
				dir: o
			};
		}
		let i = s(t.settings, "fallbackFolder"), a = i && await t.project.openKeptDirectory(i.token);
		if (!i || !a || !("folder" in a)) throw new P();
		let o = t.project.pathOf(a.folder) ?? i.path, c = w(n.path, o);
		return {
			where: c === null ? {
				kind: "kept",
				token: i.token,
				path: o
			} : {
				kind: "project",
				folder: c
			},
			dir: a.folder
		};
	}
	async function c(n, r, i) {
		let a = v(t.catalog.photoDisplayName(i), h(s(t.settings, "suffix"), e.suffix));
		for (let e = 1;; e++) {
			let i = `${y(a, e)}.tif`, o = j(n, i);
			if ((o === null || O(t, o) === void 0) && !await t.project.holds(r, i, { caseInsensitive: !0 })) return i;
		}
	}
	async function l(e, n, r) {
		let i = {
			format: "image/tiff",
			tiffBitDepth: 16,
			colorSpace: s(t.settings, "colorSpace"),
			longEdge: null,
			sharpenAmount: 0,
			includeMetadata: !0,
			includeLocation: !0
		}, a = n === "original" ? {
			...e,
			id: `${M}:${e.id}`,
			fileReading: N
		} : e, [o] = await t.export.renderPhotos([a], i, void 0, {
			processors: !1,
			signal: r
		});
		return o;
	}
	function u(e, r, i, a) {
		return d(e.path, async () => {
			let { where: o, dir: s } = a, l = await c(o, s, r), u = await s.getFileHandle(l, { create: !0 });
			try {
				let a = await u.createWritable();
				await a.write(i), await a.close();
				let c = await t.project.fileInfo(s, l);
				if (!c) throw Error(`${l} isn't there after it was written.`);
				return {
					file: n.add({
						project: e.path,
						photoId: r.id,
						where: o,
						name: l,
						...c,
						since: c.modified
					}),
					path: A(t, s, l)
				};
			} catch (e) {
				throw await s.removeEntry(l).catch(() => {}), e;
			}
		});
	}
	async function f(e, r) {
		n.remove(r.map((e) => e.id));
		for (let n of r) await (await k(t, e, n.where))?.removeEntry(n.name).catch(() => {});
	}
	async function p(e, n, s) {
		let c = E(t), d = D(t).filter((e) => n.includes(e.id) && !e.missing);
		if (!c) {
			a({
				tone: "warning",
				message: r("The folder is still being read. Try again once it has loaded.")
			});
			return;
		}
		if (d.length === 0) return;
		let p = new AbortController(), m = AbortSignal.any([p.signal, i.signal]), h = a({
			message: r("Preparing photos for {app}…", { app: e.name }),
			progress: 0,
			project: !0,
			action: {
				label: r("Cancel"),
				run: () => p.abort()
			}
		}), g = [], v = [], y = /* @__PURE__ */ new Set(), b = [], x = !1;
		try {
			for (let [e, n] of d.entries()) {
				let r = t.catalog.photoDisplayName(n);
				try {
					let e = await o(c, n), t = await l(n, s, m);
					if (m.aborted) break;
					t?.blob ? (g.push(await u(c, n, t.blob, e)), t.standIn && b.push({
						filename: r,
						used: t.standIn
					})) : (v.push(r), t?.failure && y.add(t.failure));
				} catch (e) {
					if (e instanceof P) {
						x = !0;
						break;
					}
					console.warn(`[external-editor] ${r} couldn't be sent:`, e), v.push(r);
				}
				h.update({ progress: (e + 1) / d.length });
			}
		} finally {
			h.close();
		}
		let S = g.map((e) => e.file);
		if ((m.aborted || x) && await f(c, S), !m.aborted) {
			if (x) a({
				tone: "warning",
				project: !0,
				message: r("The photo's folder can't be written to. Choose a folder for the files {app} edits.", { app: e.name }),
				action: {
					label: r("Choose folder…"),
					run: () => void F(t).then((t) => t ? _(e, n, s) : void 0)
				}
			});
			else {
				if (v.length > 0) {
					let t = r("{names} couldn't be prepared for {app}.", {
						names: v.join(", "),
						app: e.name
					});
					a({
						tone: "error",
						message: [t, ...y].join(" ")
					});
				}
				if (S.length !== 0) {
					try {
						await t.programs.open(e.token, g.map((e) => e.path));
					} catch (n) {
						console.warn(`[external-editor] ${e.path} couldn't be opened:`, n), await f(c, S), a({
							tone: "error",
							message: r("{app} couldn't be opened. If it was moved or updated, add it again in Preferences.", { app: e.name }),
							action: {
								label: r("Open Preferences"),
								run: () => t.preferences.open(M)
							}
						});
						return;
					}
					if (b.length > 0) {
						let e = {
							exported: S.length,
							failed: [],
							degradedTo8Bit: 0,
							reducedPrecision: 0,
							standIns: b
						};
						a({
							tone: "warning",
							message: t.export.describeResult(e)
						});
					}
				}
			}
		}
	}
	let m = Promise.resolve();
	function _(e, t, n) {
		return m = m.then(() => p(e, t, n)).catch((e) => console.warn("[external-editor] sending photos failed:", e)), m;
	}
	return {
		send: _,
		stop: () => i.abort()
	};
}
//#endregion
//#region src/menu.ts
var I = 20, L = `${M}.add`, R = (e) => e.length > 1 ? ` (${e.length})` : "";
function z(e, t) {
	let n = e.i18n.t, r = [];
	function i(t, n, r, i) {
		return e.registerGridMenuItem({
			id: t,
			order: n,
			label: r,
			enabled: (t) => D(e).some((e) => t.includes(e.id) && !e.missing),
			onClick: i
		}), t;
	}
	let a = (e, r, a, o) => i(`${M}.${e.id}.${r}`, a, (t) => n(o, { app: e.name }) + R(t), (n) => void t.send(e, n, r));
	return { update() {
		let t = s(e.settings, "editors"), o = t.flatMap((e, t) => {
			let n = I + t / 100;
			return e.send === "both" ? [a(e, "edited", n, "Edit in {app}"), a(e, "original", n + .005, "Edit original in {app}")] : [a(e, e.send, n, "Edit in {app}")];
		});
		t.length === 0 && o.push(i(L, I, () => n("Edit in another app…"), () => e.preferences.open(M)));
		for (let t of r) o.includes(t) || e.unregisterGridMenuItem(t);
		r = o;
	} };
}
//#endregion
//#region src/rt.ts
var B, V;
function ne(e) {
	V = e, B = e.react;
}
//#endregion
//#region src/Preferences.tsx
var H = [
	{
		value: "srgb",
		label: "sRGB"
	},
	{
		value: "display-p3",
		label: "Display P3"
	},
	{
		value: "adobe-rgb",
		label: "Adobe RGB"
	},
	{
		value: "prophoto-rgb",
		label: "ProPhoto RGB"
	}
];
function U(e) {
	let [t, n] = B.useState(() => s(V.settings, e));
	return B.useEffect(() => V.settings.onChange((t) => t === e && n(s(V.settings, e))), [e]), [t, (t) => {
		n(t), c(V.settings, e, t);
	}];
}
function W() {
	let e = V.ui, t = V.i18n.useT(), [n, r] = U("editors"), i = (e, t) => r(n.map((n) => n.id === e ? {
		...n,
		...t
	} : n)), a = async () => {
		let e = await V.programs.pick({
			title: t("Choose an app"),
			toOpen: !0
		});
		if (!e) return;
		let n = {
			id: crypto.randomUUID(),
			name: l(e.name),
			token: e.token,
			path: e.path,
			send: "edited"
		};
		r([...s(V.settings, "editors"), n]);
	}, o = async (e) => {
		let t = n.filter((t) => t.id !== e.id);
		r(t), t.some((t) => t.token === e.token) || await V.programs.forget(e.token);
	}, c = [
		{
			value: "edited",
			label: t("With edits")
		},
		{
			value: "original",
			label: t("Without edits")
		},
		{
			value: "both",
			label: t("Offer both")
		}
	];
	return /* @__PURE__ */ B.createElement(e.Section, { title: t("Apps") }, /* @__PURE__ */ B.createElement(e.Stack, { gap: 8 }, n.map((n) => /* @__PURE__ */ B.createElement(e.Stack, {
		key: n.id,
		gap: 2
	}, /* @__PURE__ */ B.createElement(e.Row, { gap: 6 }, /* @__PURE__ */ B.createElement("div", { style: {
		flex: 1,
		minWidth: 0
	} }, /* @__PURE__ */ B.createElement(e.TextInput, {
		value: n.name,
		"aria-label": t("Name in the menu"),
		title: t("Name in the menu"),
		onChange: (e) => i(n.id, { name: e })
	})), /* @__PURE__ */ B.createElement("div", { style: { flex: "0 0 auto" } }, /* @__PURE__ */ B.createElement(e.Select, {
		value: n.send,
		options: c,
		ariaLabel: t("What {app} is sent", { app: n.name }),
		title: t("Send the photo with your edits, as it was before them, or offer both in the menu."),
		onChange: (e) => i(n.id, { send: c.find((t) => t.value === e)?.value ?? "edited" })
	})), /* @__PURE__ */ B.createElement(e.Button, {
		size: "sm",
		variant: "ghost",
		"aria-label": t("Remove {app}", { app: n.name }),
		onClick: () => void o(n)
	}, t("Remove"))), /* @__PURE__ */ B.createElement("div", { style: { wordBreak: "break-all" } }, /* @__PURE__ */ B.createElement(e.Text, {
		tone: "muted",
		selectable: !0
	}, n.path)))), /* @__PURE__ */ B.createElement(e.Row, { gap: 6 }, /* @__PURE__ */ B.createElement(e.Button, {
		size: "sm",
		title: t("Then right-click photos in the Library and choose the app."),
		onClick: () => void a()
	}, t("Add an app…")))));
}
function G() {
	let t = V.ui, n = V.i18n.useT(), [r, i] = U("colorSpace"), [a, o] = U("place"), [s, c] = U("subfolder"), [l, u] = U("suffix"), d = [{
		value: "beside",
		label: n("Beside the photo")
	}, {
		value: "subfolder",
		label: n("In a subfolder")
	}];
	return /* @__PURE__ */ B.createElement(t.Section, { title: n("File") }, /* @__PURE__ */ B.createElement(t.Stack, { gap: 8 }, /* @__PURE__ */ B.createElement(t.Field, {
		label: n("Colour space"),
		title: n("The file is a 16-bit TIFF that carries its colour profile. sRGB looks right in any app. A wider space leaves room for stronger colours you make there, if the app uses the profile.")
	}, /* @__PURE__ */ B.createElement(t.Select, {
		value: r,
		options: [...H],
		ariaLabel: n("Colour space"),
		onChange: (t) => i(H.find((e) => e.value === t)?.value ?? e.colorSpace)
	})), /* @__PURE__ */ B.createElement(t.Field, { label: n("Save it") }, /* @__PURE__ */ B.createElement(t.Select, {
		value: a,
		options: d,
		ariaLabel: n("Save it"),
		onChange: (e) => o(e === "subfolder" ? "subfolder" : "beside")
	})), a === "subfolder" && /* @__PURE__ */ B.createElement(t.Field, { label: n("Subfolder") }, /* @__PURE__ */ B.createElement(t.TextInput, {
		value: s,
		placeholder: e.subfolder,
		"aria-label": n("Subfolder"),
		onChange: c
	})), /* @__PURE__ */ B.createElement(t.Field, {
		label: n("Added to the name"),
		title: n("IMG_1.NEF goes out as IMG_1{suffix}.tif.", { suffix: l || e.suffix })
	}, /* @__PURE__ */ B.createElement(t.TextInput, {
		value: l,
		placeholder: e.suffix,
		"aria-label": n("Added to the name"),
		onChange: u
	})), /* @__PURE__ */ B.createElement(K, null)));
}
function K() {
	let e = V.ui, t = V.i18n.useT(), [n, r] = U("fallbackFolder"), i = async () => {
		n && (r(null), await V.project.forgetKeptDirectory(n.token));
	};
	return /* @__PURE__ */ B.createElement(e.Field, {
		label: t("Folder for read-only photos"),
		title: t("Where the file goes when the photo's own folder can't be written to, such as a memory card or a photo server.")
	}, /* @__PURE__ */ B.createElement(e.Row, {
		gap: 6,
		wrap: !0
	}, /* @__PURE__ */ B.createElement("div", { style: {
		flex: 1,
		minWidth: 0,
		wordBreak: "break-all"
	} }, /* @__PURE__ */ B.createElement(e.Text, {
		tone: "muted",
		selectable: !0
	}, n ? n.path : t("Ask when it's needed"))), /* @__PURE__ */ B.createElement(e.Button, {
		size: "sm",
		onClick: () => void F(V)
	}, t(n ? "Change…" : "Choose folder…")), n && /* @__PURE__ */ B.createElement(e.Button, {
		size: "sm",
		variant: "ghost",
		onClick: () => void i()
	}, t("Forget"))));
}
function q() {
	let e = V.ui, t = V.i18n.useT(), [n, r] = U("stack"), [i, a] = U("cover"), o = [{
		value: "result",
		label: t("The edited file")
	}, {
		value: "original",
		label: t("The original")
	}];
	return /* @__PURE__ */ B.createElement(e.Section, { title: t("Back in the Library") }, /* @__PURE__ */ B.createElement(e.Stack, { gap: 8 }, /* @__PURE__ */ B.createElement(e.Toggle, {
		checked: n,
		label: t("Stack it with the original"),
		onChange: r
	}), n && /* @__PURE__ */ B.createElement(e.Field, { label: t("On top of the stack") }, /* @__PURE__ */ B.createElement(e.Select, {
		value: i,
		options: o,
		ariaLabel: t("On top of the stack"),
		onChange: (e) => a(e === "original" ? "original" : "result")
	}))));
}
function J() {
	return /* @__PURE__ */ B.createElement(V.ui.Stack, { gap: 12 }, /* @__PURE__ */ B.createElement(W, null), /* @__PURE__ */ B.createElement(G, null), /* @__PURE__ */ B.createElement(q, null));
}
//#endregion
//#region src/sent.ts
var Y = "sent", X = 2592e6;
function re(e) {
	if (typeof e != "object" || !e) return null;
	let { kind: t, folder: n, token: r, path: i } = e;
	return t === "project" && typeof n == "string" ? {
		kind: t,
		folder: n
	} : t === "kept" && typeof r == "string" && typeof i == "string" ? {
		kind: t,
		token: r,
		path: i
	} : null;
}
function ie(e) {
	if (typeof e != "object" || !e) return null;
	let { id: t, project: n, photoId: r, where: i, name: a, size: o, modified: s, since: c, at: l, resultId: u } = e, d = re(i);
	return !d || typeof t != "string" || typeof n != "string" || typeof r != "string" || typeof a != "string" || typeof o != "number" || typeof s != "number" || typeof c != "number" || typeof l != "number" ? null : {
		id: t,
		project: n,
		photoId: r,
		where: d,
		name: a,
		size: o,
		modified: s,
		since: c,
		at: l,
		...typeof u == "string" ? { resultId: u } : {}
	};
}
function ae(e, t = Date.now) {
	let n = () => {
		let t = e.get(Y, []);
		return Array.isArray(t) ? t.map(ie).filter((e) => e !== null) : [];
	}, r = (n) => e.set(Y, n.filter((e) => t() - e.at < X).slice(-300));
	return {
		list: n,
		add(e) {
			let i = {
				...e,
				id: crypto.randomUUID(),
				at: t()
			};
			return r([...n(), i]), i;
		},
		update: (e, t) => r(n().map((n) => n.id === e ? {
			...n,
			...t
		} : n)),
		remove: (e) => r(n().filter((t) => !e.includes(t.id)))
	};
}
//#endregion
//#region src/watch.ts
var oe = 2e3, se = 3, ce = 5, Z = 4, Q = (e, t) => e.size !== t.size || e.modified !== t.modified;
function le(e, t) {
	return !e.dateTimeOriginal || e.dateTimeOriginal !== t.dateTimeOriginal || e.subSecTimeOriginal && t.subSecTimeOriginal && e.subSecTimeOriginal !== t.subSecTimeOriginal ? !1 : e.cameraModel === t.cameraModel;
}
function ue(e, t) {
	let n = e.i18n.t, r = /* @__PURE__ */ new Map(), i = /* @__PURE__ */ new Map(), a = /* @__PURE__ */ new Map(), o = /* @__PURE__ */ new Map(), c = 0, l = !1, u = (t) => D(e).find((e) => e.id === t.photoId);
	function p(e, t) {
		let n = a.get(e);
		return n && !Q(n, t) ? (a.delete(e), !0) : (a.set(e, t), !1);
	}
	function m(t, r) {
		let i = u(t);
		e.ui.notify({
			tone: "success",
			project: !0,
			message: r && i ? n("{name} is in the Library, stacked with {original}.", {
				name: t.name,
				original: e.catalog.photoDisplayName(i)
			}) : n("{name} is in the Library.", { name: t.name })
		});
	}
	async function h(n, r, i) {
		let a = !n.resultId, o = a && s(e.settings, "stack") && await ee(e, n.photoId, r);
		t.update(n.id, {
			...i,
			resultId: r,
			at: Date.now()
		}), a && m(n, o);
	}
	async function g(r, a, o) {
		let [s] = await e.library.importInPlace([a]);
		if (s && "id" in s) return i.delete(a), h(r, s.id, o);
		let c = (i.get(a) ?? 0) + 1;
		i.set(a, c), !(c < Z) && (i.delete(a), t.update(r.id, o), console.warn(`[external-editor] ${a}: ${s?.error ?? "no answer"}`), e.ui.notify({
			tone: "error",
			project: !0,
			message: n("{name} was saved, but Safelight can't read it.", { name: r.name })
		}));
	}
	function _(t, r) {
		let i = e.project.pathOf(r) ?? r.name;
		e.ui.notify({
			tone: "success",
			message: n("{name} was saved in {folder}, outside the open folder, so it isn't in the Library.", {
				name: t.name,
				folder: i
			}),
			action: {
				label: n("Show in folder"),
				run: () => void e.project.reveal(A(e, r, t.name))
			}
		});
	}
	async function v(n, i) {
		let a = await k(e, n, i.where), o;
		try {
			o = a && await e.project.fileInfo(a, i.name);
		} catch {
			return;
		}
		if (!a || !o) {
			let e = (r.get(i.id) ?? 0) + 1;
			r.set(i.id, e), a && e >= ce && t.remove([i.id]);
			return;
		}
		r.delete(i.id);
		let s = o, c = j(i.where, i.name);
		if (!Q(i, s)) {
			let t = c !== null && i.resultId === void 0 ? O(e, c) : void 0;
			t && await h(i, t.id, s);
		} else if (p(A(e, a, i.name), s)) {
			if (c !== null) return g(i, c, s);
			i.resultId === void 0 && _(i, a), t.update(i.id, {
				...s,
				resultId: "",
				at: Date.now()
			});
		}
	}
	function y(e, t, n) {
		let r = n.filter((t) => b(e, t.name)).sort((e, t) => t.name.length - e.name.length || t.at - e.at);
		if (r[0] || !t) return r[0];
		let i = n.filter((n) => {
			let r = u(n);
			return r && !x(e, r.filename) && le(t, r.exif);
		});
		return new Set(i.map((e) => u(e)?.relPath)).size === 1 ? i.sort((e, t) => t.at - e.at)[0] : void 0;
	}
	async function S(n, r, i) {
		let a = {
			kind: "project",
			folder: r
		}, s = await k(e, n, a);
		if (!s) return !1;
		let c = new Set(i.map((e) => e.name.toLowerCase())), l = /* @__PURE__ */ new Map();
		for (let t of D(e)) t.folder === r && !t.copyOf && l.set(t.filename.toLowerCase(), t);
		let u = Math.min(...i.map((e) => e.since)), d = !1;
		for await (let f of s.keys()) {
			if (c.has(f.toLowerCase()) || f.startsWith(".") || !e.library.isSupportedName(f)) continue;
			let m = T(r, f), _ = l.get(f.toLowerCase());
			if (_ && (e.catalog.stackOf(_.id) || !y(f, _.exif, i))) continue;
			let v;
			try {
				v = await e.project.fileInfo(s, f);
			} catch {
				d = !0;
				continue;
			}
			if (!v || o.get(m) === v.modified) continue;
			if (v.modified < u) {
				o.set(m, v.modified);
				continue;
			}
			if (!p(m, v)) {
				d = !0;
				continue;
			}
			let b = y(f, _?.exif ?? (await e.library.readMetadata(await s.getFileHandle(f)))?.exif ?? null, i);
			if (!b) {
				o.set(m, v.modified);
				continue;
			}
			let x = t.add({
				project: n.path,
				photoId: b.photoId,
				where: a,
				name: f,
				size: -1,
				modified: 0,
				since: b.since
			});
			_ ? await h(x, _.id, v) : await g(x, m, v);
		}
		return d;
	}
	async function C(n) {
		let r = E(e);
		if (!r) return;
		let i = () => t.list().filter((e) => e.project === r.path);
		if (i().length === 0) return;
		let a = async () => {
			for (let e of i()) await v(r, e);
			if (!n && c++ % se !== 0 && !l) return;
			l = !1;
			let e = /* @__PURE__ */ new Map();
			for (let t of i()) {
				if (t.where.kind !== "project") continue;
				let { folder: n } = t.where;
				e.set(n, [...e.get(n) ?? [], t]);
			}
			for (let [t, n] of e) l = await S(r, t, n) || l;
		};
		await (n ? d(r.path, a) : f(r.path, a));
	}
	let w = (e) => C(e).catch((e) => console.warn("[external-editor] looking for saved files failed:", e)), M = setInterval(() => void w(!1), oe), N = () => void w(!1);
	return window.addEventListener("focus", N), {
		check: () => C(!0),
		stop() {
			clearInterval(M), window.removeEventListener("focus", N);
		}
	};
}
//#endregion
//#region src/index.tsx
var $ = [];
function de(e) {
	ne(e);
	let t = ae(e.settings), n = te(e, t), r = ue(e, t), i = z(e, n);
	i.update(), e.registerSettings({
		fields: [],
		component: J,
		keywords: [
			"external editor",
			"apps",
			"TIFF",
			"colour space",
			"subfolder",
			"suffix",
			"stack"
		]
	}), e.registerKeybinding({
		id: `${M}.send`,
		label: "Edit in the first app on the list",
		category: "General",
		defaultCombo: "",
		handler: () => {
			let t = s(e.settings, "editors")[0];
			if (!t) return e.preferences.open(M);
			n.send(t, e.catalog.targetIds(), t.send === "original" ? "original" : "edited");
		}
	}), $ = [
		e.settings.onChange((e) => {
			e === "editors" && i.update();
		}),
		() => r.stop(),
		() => n.stop()
	];
}
function fe() {
	for (let e of $) e();
	$ = [];
}
//#endregion
export { de as activate, fe as deactivate };

//# sourceMappingURL=index.js.map