//! Where a new chat works: in one of the projects, or in none.

use crate::art;
use crate::look::Look;
use crate::menu::{Menu, item};
use crate::people::Place;
use crate::state::State;
use crate::view::NAME;
use rune::{El, Tx, el, icon, row, text};

const NONE: &str = "No project";

impl State {
    /// A place by its project and its own name, once where they are the same.
    pub fn beneath(&self, place: &Place) -> String {
        if self.starter(place) {
            return NONE.into();
        }
        let project = self.projects.iter().find(|project| project.id == place.project);
        match project.map(|project| project.name.as_str()) {
            Some(project) if project != place.name => format!("{project} · {}", place.name),
            _ => place.name.clone(),
        }
    }

    /// What is written, and who it is for, go with it.
    fn move_to(&mut self, place: String) {
        let Some(fresh) = &mut self.fresh else { return };
        if fresh.place != place {
            fresh.place = place;
            self.error = None
        }
    }
}

/// The project alone, where its name says enough.
fn short(s: &State, place: &Place, enough: bool) -> String {
    let project = s.projects.iter().find(|project| enough && project.id == place.project && !s.starter(place));
    project.map_or_else(|| s.beneath(place), |project| project.name.clone())
}

/// Under the message box of a chat that has not started.
pub fn chip(s: &State, place: &Place, l: &Look) -> El {
    let name = short(s, place, place.branch == place.name);
    row()
        .key("where")
        .role("button")
        .label(format!("Where it works: {name}"))
        .focusable(true)
        .h(24.0)
        .px(8.0)
        .ml(-8.0)
        .gap(6.0)
        .center_y()
        .radius(7.0)
        .hover_fill(l.hover)
        .focus_ring(2.0, 0.0, l.ring)
        .expanded(s.menu == Some(Menu::Places))
        .on_press(|s: &mut State| s.menu = Some(Menu::Places))
        .child(icon(if s.starter(place) { &art::TALK } else { &art::FOLDER }, 13.0).color(l.quiet))
        .child(text(name).font(NAME).color(l.quiet).truncate().shrink())
        .child(icon(&art::DOWN, 12.0).color(l.quiet))
}

pub fn list(s: &State, mut list: El, l: &Look) -> El {
    let now = s.fresh.as_ref().map(|fresh| fresh.place.as_str());
    let own = s.places.iter().filter(|place| !place.bot_home);
    let alone = |place: &Place| s.places.iter().filter(|one| one.project == place.project).count() == 1;
    let (none, projects): (Vec<&Place>, Vec<&Place>) = own.partition(|place| s.starter(place));
    for (at, place) in none.into_iter().take(1).chain(projects).enumerate() {
        let to = place.id.clone();
        list = list.child(item(at, &short(s, place, alone(place)), now == Some(&place.id), l).on_press(
            move |s: &mut State, tx: &mut Tx| {
                s.menu = None;
                s.move_to(to.clone());
                tx.focus("draft", false)
            },
        ))
    }
    list.child(el().key("line").w_full().h(1.0).my(3.0).fill(l.line)).child(
        item(usize::MAX, "Add a project", false, l).on_press(|s: &mut State| {
            s.menu = None;
            s.set_up(true)
        }),
    )
}
