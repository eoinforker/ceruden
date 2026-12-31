//! Which lines changed between two versions of a file.

/// Unchanged lines kept either side of a change.
const AROUND: usize = 3;
/// Past this many edits the changed middle is shown as one replacement.
const EDITS: usize = 1000;

#[derive(Debug, PartialEq)]
pub enum Line {
    /// Unchanged lines left out here.
    Skipped(usize),
    /// Its number before and after, both counted from 1.
    Same(usize, usize),
    Removed(usize),
    Added(usize),
}

pub fn lines(before: &str, after: &str) -> Vec<Line> {
    let (old, new): (Vec<&str>, Vec<&str>) = (before.lines().collect(), after.lines().collect());
    let top = old.iter().zip(&new).take_while(|(a, b)| a == b).count();
    let end = old[top..].iter().rev().zip(new[top..].iter().rev()).take_while(|(a, b)| a == b).count();
    let kept = shared(&old[top..old.len() - end], &new[top..new.len() - end]);
    let same = (0..top)
        .map(|at| (at, at))
        .chain(kept.into_iter().map(|(a, b)| (a + top, b + top)))
        .chain((0..end).map(|at| (old.len() - end + at, new.len() - end + at)));
    let (mut a, mut b, mut all) = (0, 0, Vec::new());
    for (to_a, to_b) in same.chain([(old.len(), new.len())]) {
        all.extend((a..to_a).map(|at| Line::Removed(at + 1)));
        all.extend((b..to_b).map(|at| Line::Added(at + 1)));
        if to_a < old.len() {
            all.push(Line::Same(to_a + 1, to_b + 1))
        }
        (a, b) = (to_a + 1, to_b + 1);
    }
    folded(all)
}

/// Myers' shortest edit: the pairs of lines both sides keep, in order.
fn shared(old: &[&str], new: &[&str]) -> Vec<(usize, usize)> {
    let (n, m) = (old.len() as isize, new.len() as isize);
    if n == 0 || m == 0 {
        return Vec::new();
    }
    let most = (n + m).min(EDITS as isize);
    let middle = most + 1;
    let mut best = vec![0isize; 2 * middle as usize + 1];
    let mut trail: Vec<Vec<isize>> = Vec::new();
    let down = |best: &[isize], k: isize, d: isize| {
        k == -d || (k != d && best[(middle + k - 1) as usize] < best[(middle + k + 1) as usize])
    };
    for d in 0..=most {
        trail.push(best[(middle - d - 1).max(0) as usize..=(middle + d + 1) as usize].to_vec());
        for k in (-d..=d).step_by(2) {
            let mut x =
                if down(&best, k, d) { best[(middle + k + 1) as usize] } else { best[(middle + k - 1) as usize] + 1 };
            while x < n && x - k < m && old[x as usize] == new[(x - k) as usize] {
                x += 1
            }
            best[(middle + k) as usize] = x;
            if x >= n && x - k >= m {
                return back(&trail, n, m);
            }
        }
    }
    Vec::new()
}

fn back(trail: &[Vec<isize>], n: isize, m: isize) -> Vec<(usize, usize)> {
    let (mut x, mut y, mut kept) = (n, m, Vec::new());
    for (d, best) in trail.iter().enumerate().rev() {
        let (d, k) = (d as isize, x - y);
        let at = |k: isize| best[(k + d + 1) as usize];
        let from = if k == -d || (k != d && at(k - 1) < at(k + 1)) { k + 1 } else { k - 1 };
        let (to_x, to_y) = if d == 0 { (0, 0) } else { (at(from), at(from) - from) };
        while x > to_x && y > to_y {
            (x, y) = (x - 1, y - 1);
            kept.push((x as usize, y as usize))
        }
        (x, y) = (to_x, to_y)
    }
    kept.reverse();
    kept
}

/// Leaves out unchanged lines far from any change.
fn folded(all: Vec<Line>) -> Vec<Line> {
    let changed: Vec<usize> =
        all.iter().enumerate().filter(|(_, line)| !matches!(line, Line::Same(..))).map(|(at, _)| at).collect();
    let (mut next, mut skipped, mut shown) = (0, 0, Vec::new());
    for (at, line) in all.into_iter().enumerate() {
        while next < changed.len() && changed[next] < at {
            next += 1
        }
        let near =
            changed.get(next).is_some_and(|to| to - at <= AROUND) || next > 0 && at - changed[next - 1] <= AROUND;
        if !near {
            skipped += 1;
            continue;
        }
        if skipped > 0 {
            shown.push(Line::Skipped(std::mem::take(&mut skipped)))
        }
        shown.push(line)
    }
    if skipped > 0 && !shown.is_empty() {
        shown.push(Line::Skipped(skipped))
    }
    shown
}

#[cfg(test)]
mod tests {
    use super::*;

    fn drawn(before: &str, after: &str) -> Vec<String> {
        let words = |from: &str, at: usize| from.lines().nth(at - 1).unwrap().to_string();
        let one = |line| match line {
            Line::Skipped(count) => format!("~{count}"),
            Line::Same(a, b) => format!(" {a}:{b} {}", words(after, b)),
            Line::Removed(a) => format!("-{a} {}", words(before, a)),
            Line::Added(b) => format!("+{b} {}", words(after, b)),
        };
        lines(before, after).into_iter().map(one).collect()
    }

    #[test]
    fn keeps_the_lines_both_versions_share() {
        assert_eq!(
            drawn("a\nb\nc\nd\ne\nf\ng\nh\n", "a\nb\nc\nd\nX\nf\nY\nh\nz\n"),
            ["~1", " 2:2 b", " 3:3 c", " 4:4 d", "-5 e", "+5 X", " 6:6 f", "-7 g", "+7 Y", " 8:8 h", "+9 z"]
        );
        assert_eq!(drawn("", "one\ntwo"), ["+1 one", "+2 two"]);
        assert_eq!(drawn("one\n", ""), ["-1 one"]);
        assert_eq!(drawn("same\n", "same\n"), Vec::<String>::new());
    }

    /// Whatever is drawn must rebuild both versions exactly.
    #[test]
    fn rebuilds_both_versions() {
        let mut seed = 7u32;
        let mut next = |most: u32| {
            seed = seed.wrapping_mul(1_664_525).wrapping_add(1_013_904_223);
            (seed >> 16) % most
        };
        for _ in 0..400 {
            let old: Vec<String> = (0..next(14)).map(|_| next(5).to_string()).collect();
            let new: Vec<String> = (0..next(14)).map(|_| next(5).to_string()).collect();
            let (mut a, mut b, mut from) = (Vec::new(), Vec::new(), (0, 0));
            for line in lines(&old.join("\n"), &new.join("\n")) {
                match line {
                    Line::Skipped(count) => {
                        a.extend_from_slice(&old[from.0..from.0 + count]);
                        b.extend_from_slice(&new[from.1..from.1 + count])
                    }
                    Line::Same(one, other) => {
                        a.push(new[other - 1].clone());
                        b.push(old[one - 1].clone())
                    }
                    Line::Removed(at) => a.push(old[at - 1].clone()),
                    Line::Added(at) => b.push(new[at - 1].clone()),
                }
                from = (a.len(), b.len());
            }
            if old != new {
                assert_eq!((a, b), (old, new))
            }
        }
    }
}
