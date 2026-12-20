from manim import *


class MasteryAtlasOverview(Scene):
    def construct(self):
        self.camera.background_color = "#101827"

        title = Text("MASTERY ATLAS", font_size=34, weight=BOLD, color="#F4F7FB")
        subtitle = Text(
            "From learning ideas to evidence-informed understanding",
            font_size=18,
            color="#B7C5D8",
        )
        heading = VGroup(title, subtitle).arrange(DOWN, buff=0.16).to_edge(UP, buff=0.58)
        self.add(heading)

        cards = [
            (
                "01",
                "Graph propositions",
                "Ideas to explore",
                "Not proof of learning",
                "#55C2C9",
            ),
            (
                "02",
                "Demonstrated evidence",
                "Validated learner work",
                "Independent or assisted",
                "#8EA9FF",
            ),
            (
                "03",
                "Mastery projection",
                "Deterministic summary",
                "Rebuildable from evidence",
                "#F2B66D",
            ),
        ]
        card_width = 3.55
        card_height = 2.52
        positions = [LEFT * 4.15, ORIGIN, RIGHT * 4.15]
        card_groups = []

        for (number, name, line1, line2, accent), position in zip(cards, positions):
            box = RoundedRectangle(
                width=card_width,
                height=card_height,
                corner_radius=0.16,
                stroke_color=accent,
                stroke_width=2,
                fill_color="#182438",
                fill_opacity=1,
            )
            number_text = Text(number, font_size=15, weight=BOLD, color=accent)
            name_text = Text(name, font_size=21, weight=BOLD, color="#F4F7FB")
            detail = VGroup(
                Text(line1, font_size=15, color="#D5DEEA"),
                Text(line2, font_size=13, color="#91A2B8"),
            ).arrange(DOWN, aligned_edge=LEFT, buff=0.14)
            content = VGroup(number_text, name_text, detail).arrange(
                DOWN, aligned_edge=LEFT, buff=0.2
            )
            content.move_to(box.get_center()).align_to(box, LEFT).shift(RIGHT * 0.26)
            group = VGroup(box, content).move_to(position + DOWN * 0.18)
            card_groups.append(group)
            self.add(group)

        for start, end in ((card_groups[0], card_groups[1]), (card_groups[1], card_groups[2])):
            arrow = Arrow(
                start.get_right() + RIGHT * 0.08,
                end.get_left() + LEFT * 0.08,
                buff=0.04,
                color="#D5DEEA",
                stroke_width=3,
                max_tip_length_to_length_ratio=0.22,
            )
            self.add(arrow)

        footer = Text(
            "Evidence is authoritative; the graph is a source of ideas.",
            font_size=16,
            color="#B7C5D8",
        ).to_edge(DOWN, buff=0.58)
        self.add(footer)
