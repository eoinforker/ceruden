//! How the browser beside the chat looks: tabs, the address, and the page itself.

use crate::address::short;
use crate::art;
use crate::look::Look;
use crate::state::{Panel, State};
use crate::view::{BODY, NAME, SMALL, STRONG, middle, panel, panel_head, small_button, spinner};
use crate::web::{Asking, Page, Web};
use crate::welcome::{button, field};
use rune::{El, SurfaceFit, Tx, col, el, icon, row, text, text_input};
use serde_json::json;

pub fn browser(s: &State, l: &Look) -> El {
    let web = &s.web;
    let front = web.front();
    let mut head = panel_head().pl(8.0).gap(4.0);
    for page in &web.tabs {
        head = head.child(tab(page, front.is_some_and(|front| front.id == page.id), l))
    }
    head = head
        .children((!web.tabs.is_empty()).then(|| {
            small_button("new-page", "New tab", &art::PLUS, l).on_press(|s: &mut State, tx: &mut Tx| s.new_page(tx))
        }))
        .children(web.tabs.is_empty().then(|| text("Browser").font(STRONG).color(l.text).pl(8.0)))
        .child(el().grow(1.0))
        .child(small_button("close-web", "Close", &art::CROSS, l).on_press(|s: &mut State| s.toggle(Panel::Browser)));
    panel("web", "Browser")
        .child(head)
        .child(bar(web, l))
        .children(web.error.as_ref().map(|words| {
            row().px(16.0).pb(8.0).child(text(words.clone()).role("alert").font(NAME).color(l.bad).wrap())
        }))
        .child(el().w_full().h(1.0).fill(l.line))
        .child(inside(web, l))
}

fn tab(page: &Page, on: bool, l: &Look) -> El {
    let (show, close) = (page.id.clone(), page.id.clone());
    let named =
        [page.title.trim(), short(&page.url)].into_iter().find(|name| !name.is_empty() && *name != "about:blank");
    let title = named.unwrap_or("New tab").to_string();
    let one = row()
        .key(format!("page-{}", page.id))
        .role("tab")
        .checked(on)
        .label(title.clone())
        .help(title.clone())
        .focusable(true)
        .h(28.0)
        .pl(10.0)
        .pr(if on { 2.0 } else { 10.0 })
        .gap(4.0)
        .max_w(190.0)
        .min_w(0.0)
        .shrink()
        .center_y()
        .radius(9.0)
        .focus_ring(2.0, 0.0, l.ring)
        .on_press(move |s: &mut State, tx: &mut Tx| {
            s.show_page(&show);
            tx.focus("web-page", false)
        })
        .child(text(title).font(NAME).color(if on { l.text } else { l.quiet }).truncate().shrink().min_w(0.0));
    if on {
        one.fill(l.soft).child(
            small_button("close-page", "Close this tab", &art::CROSS, l)
                .on_press(move |s: &mut State| s.close_page(&close)),
        )
    } else {
        one.hover_fill(l.soft.alpha(0.6))
    }
}

fn bar(web: &Web, l: &Look) -> El {
    let going = |key: &'static str, label, picture, method: &'static str| {
        let one = small_button(key, label, picture, l);
        if web.tabs.is_empty() {
            one.opacity(0.4)
        } else {
            one.on_press(move |s: &mut State| s.travel(method, json!({})))
        }
    };
    let busy = web.going || web.opening;
    row()
        .w_full()
        .px(8.0)
        .pb(8.0)
        .gap(2.0)
        .center_y()
        .child(going("web-back", "Back", &art::BACK, "browser.back"))
        .child(going("web-ahead", "Forward", &art::AHEAD, "browser.forward"))
        .child(going("web-again", "Reload", &art::AGAIN, "browser.reload"))
        .child(
            row()
                .grow(1.0)
                .min_w(0.0)
                .h(30.0)
                .ml(6.0)
                .px(10.0)
                .gap(8.0)
                .center_y()
                .radius(9.0)
                .fill(l.soft)
                .child(if busy { spinner(13.0, l.busy) } else { icon(&art::GLOBE, 13.0).color(l.quiet) })
                .child(
                    text_input(&web.address, NAME)
                        .key("web-address")
                        .label("Address")
                        .placeholder("Address, port or search", l.quiet)
                        .color(l.text)
                        .caret(l.text, l.ring)
                        .grow(1.0)
                        .min_w(0.0)
                        .single_line()
                        .select_all_on_focus(true)
                        .on_focus_change(|s: &mut State, on, tx: &mut Tx| {
                            s.web.whole = on;
                            tx.wake_after(std::time::Duration::from_millis(1))
                        })
                        .on_edit(|s: &mut State| &mut s.web.address)
                        .on_submit(|s: &mut State, tx: &mut Tx| s.visit(tx)),
                ),
        )
}

fn inside(web: &Web, l: &Look) -> El {
    let room = col()
        .key("web-room")
        .w_full()
        .grow(1.0)
        .min_h(0.0)
        .on_layout_tx(|s: &mut State, [_, _, wide, tall]: [f32; 4], tx: &mut Tx| s.fit_web(wide, tall, tx.scale()));
    if web.tabs.is_empty() {
        return room.children((web.known && web.error.is_none() && !web.opening).then(|| welcome(l)));
    }
    let page = el()
        .key("web-page")
        .label("Web page")
        .focusable(true)
        .w_full()
        .grow(1.0)
        .min_h(0.0)
        .cursor(web.cursor)
        .on_pointer_move_local(|s: &mut State, at, _| s.point(at.x, at.y))
        .on_drag(|s: &mut State, drag, tx| {
            tx.focus("web-page", false);
            s.drag_page(drag)
        })
        .on_secondary_press_local(|s: &mut State, at, _| {
            s.press_page(at.x, at.y, true, "right");
            s.press_page(at.x, at.y, false, "right")
        })
        .on_wheel(|s: &mut State, event, _| {
            s.turn_page(event);
            true
        })
        .on_key(|s: &mut State, event, tx| s.page_key(event, tx))
        .on_focus_change(|s: &mut State, on, _: &mut Tx| s.web.focused = on);
    let page = if web.seen { page.pixels_fit(&web.picture, SurfaceFit::Fit) } else { page.child(middle("", l)) };
    room.child(page).children(web.dialog.as_ref().map(|asking| dialog(asking, l))).children(
        (!web.link.is_empty() && web.dialog.is_none()).then(|| {
            row()
                .key("web-link")
                .absolute(8.0, -30.0)
                .max_w(320.0)
                .h(22.0)
                .px(8.0)
                .center_y()
                .radius(6.0)
                .fill(l.raised)
                .border(1.0, l.line)
                .inert()
                .child(text(short(&web.link).to_string()).font(SMALL).color(l.quiet).truncate().shrink().min_w(0.0))
        }),
    )
}

fn welcome(l: &Look) -> El {
    col()
        .w_full()
        .grow(1.0)
        .center()
        .gap(6.0)
        .px(32.0)
        .child(icon(&art::GLOBE, 22.0).color(l.quiet))
        .child(text("Open a page beside the chat").font(BODY).color(l.text))
        .child(text("Type a port like 3000 to see what your agent is building.").font(NAME).color(l.quiet).wrap())
}

/// What the page is asking, held over it as it waits.
fn dialog(asking: &Asking, l: &Look) -> El {
    let leaving = asking.kind == "beforeunload";
    let words = if leaving { "Leave this page? What you typed may be lost.".into() } else { asking.words.clone() };
    let (yes, no) = if leaving { ("Leave", "Stay") } else { ("OK", "Cancel") };
    let buttons = row()
        .w_full()
        .gap(8.0)
        .child(el().grow(1.0))
        .children(
            (asking.kind != "alert")
                .then(|| button("web-no", no, None, false, l).on_press(|s: &mut State| s.answer_page(false))),
        )
        .child(button("web-yes", yes, None, true, l).on_press(|s: &mut State| s.answer_page(true)));
    col().key("web-dialog").absolute(0.0, 0.0).w_full().h_full().center().fill(l.sheet.alpha(0.6)).child(
        col()
            .role("dialog")
            .label("The page is asking")
            .w(320.0)
            .padding(16.0)
            .gap(14.0)
            .radius(14.0)
            .fill(l.raised)
            .border(1.0, l.line)
            .child(text(words).font(BODY).color(l.text).wrap())
            .children((asking.kind == "prompt").then(|| {
                field(&asking.typed, "web-answer", "Your answer", "", l)
                    .on_edit_opt(|s: &mut State| s.web.dialog.as_mut().map(|asking| &mut asking.typed))
                    .on_submit(|s: &mut State, _: &mut Tx| s.answer_page(true))
            }))
            .child(buttons),
    )
}
