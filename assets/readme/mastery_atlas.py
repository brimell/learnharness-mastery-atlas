from manim import *


class MasteryAtlasOverview(Scene):
    def construct(self):
        self.camera.background_color = "#0B1220"
        font = "Arial"
        ink = "#F3F6FC"
        muted = "#A8B6CA"
        panel = "#121E31"
        accents = ["#49D6C8", "#8CA8FF", "#FFC477"]

        title = Text("MASTERY ATLAS", font=font, font_size=32, weight=BOLD, color=ink)
        subtitle = Text(
            "A careful path from learning ideas to demonstrated understanding",
            font=font,
            font_size=17,
            color=muted,
        )
        VGroup(title, subtitle).arrange(DOWN, buff=0.12).to_edge(UP, buff=0.48)
        self.add(title, subtitle)

        centers = [LEFT * 4.2, ORIGIN, RIGHT * 4.2]
        card_width, card_height = 3.52, 3.55
        cards = []

        for index, (center, accent) in enumerate(zip(centers, accents)):
            frame = RoundedRectangle(
                width=card_width,
                height=card_height,
                corner_radius=0.18,
                stroke_color=accent,
                stroke_width=1.7,
                fill_color=panel,
                fill_opacity=1,
            ).move_to(center + DOWN * 0.12)
            halo = Circle(radius=0.78, stroke_width=0, fill_color=accent, fill_opacity=0.075)
            halo.move_to(frame.get_center() + UP * 0.76)
            cards.append((frame, halo))
            self.add(frame, halo)

        # Graph: connected concepts, with one highlighted proposition.
        graph_center = cards[0][0].get_center() + UP * 0.78
        graph_points = [
            graph_center + LEFT * 0.48 + UP * 0.2,
            graph_center + RIGHT * 0.48 + UP * 0.2,
            graph_center + LEFT * 0.52 + DOWN * 0.35,
            graph_center + RIGHT * 0.5 + DOWN * 0.35,
            graph_center + DOWN * 0.02,
        ]
        for a, b in [(0, 1), (0, 2), (0, 4), (1, 3), (1, 4), (2, 4), (3, 4)]:
            self.add(Line(graph_points[a], graph_points[b], color="#426078", stroke_width=2))
        for i, point in enumerate(graph_points):
            color = accents[0] if i == 4 else "#91B9C8"
            radius = 0.115 if i == 4 else 0.075
            self.add(Circle(radius=radius, stroke_color=color, stroke_width=2, fill_color=panel, fill_opacity=1).move_to(point))
        self.add(Circle(radius=0.19, stroke_color=accents[0], stroke_width=1, fill_opacity=0).move_to(graph_points[4]))

        # Evidence: a learner-work sheet with an explicit validation mark.
        evidence_center = cards[1][0].get_center() + UP * 0.78
        sheet = RoundedRectangle(
            width=0.86,
            height=1.12,
            corner_radius=0.1,
            stroke_color="#AFC1FF",
            stroke_width=2,
            fill_color="#1A2942",
            fill_opacity=1,
        ).move_to(evidence_center + LEFT * 0.08)
        self.add(sheet)
        for y, width in [(0.25, 0.48), (0.04, 0.48), (-0.17, 0.34)]:
            self.add(Line(sheet.get_center() + LEFT * 0.2 + UP * y, sheet.get_center() + LEFT * 0.2 + UP * y + RIGHT * width, color="#8095C5", stroke_width=2))
        check_center = sheet.get_right() + DOWN * 0.31 + RIGHT * 0.02
        check = VGroup(
            Line(check_center + LEFT * 0.13, check_center + DOWN * 0.02, color=accents[1], stroke_width=4),
            Line(check_center + DOWN * 0.02, check_center + RIGHT * 0.2 + UP * 0.17, color=accents[1], stroke_width=4),
        )
        badge = Circle(radius=0.25, stroke_color=panel, stroke_width=3, fill_color="#1A2942", fill_opacity=1).move_to(check_center)
        self.add(badge, check)

        # Projection: a compact, rebuildable profile assembled from evidence.
        projection_center = cards[2][0].get_center() + UP * 0.76
        ring = Circle(radius=0.56, stroke_color="#34445B", stroke_width=9).move_to(projection_center)
        arc = Arc(radius=0.56, start_angle=-PI / 2, angle=TAU * 0.72, color=accents[2], stroke_width=9).move_to(projection_center)
        self.add(ring, arc)
        self.add(Text("↻", font=font, font_size=32, color=accents[2]).move_to(projection_center))

        labels = [
            ("01  /  EXPLORE", "Graph propositions", "Connected ideas to explore", "Not proof of learning"),
            ("02  /  VALIDATE", "Demonstrated evidence", "Learner work, checked", "Independent or assisted"),
            ("03  /  REBUILD", "Mastery projection", "A deterministic summary", "Rebuilt from evidence"),
        ]
        for (frame, _), accent, (eyebrow, heading, line_one, line_two) in zip(cards, accents, labels):
            left = frame.get_left() + RIGHT * 0.25
            self.add(
                Text(eyebrow, font=font, font_size=11, weight=BOLD, color=accent).move_to(left + RIGHT * 1.51 + DOWN * 0.22),
                Text(heading, font=font, font_size=17, weight=BOLD, color=ink).move_to(left + RIGHT * 1.51 + DOWN * 0.73),
                Text(line_one, font=font, font_size=13, color="#D7E0ED").move_to(left + RIGHT * 1.51 + DOWN * 1.13),
                Text(line_two, font=font, font_size=12, color=muted).move_to(left + RIGHT * 1.51 + DOWN * 1.42),
            )

        for left_card, right_card in [(cards[0][0], cards[1][0]), (cards[1][0], cards[2][0])]:
            start = left_card.get_right() + RIGHT * 0.08
            end = right_card.get_left() + LEFT * 0.08
            self.add(Arrow(start, end, buff=0.02, color="#64758E", stroke_width=2.5, max_tip_length_to_length_ratio=0.3))

        footer_box = RoundedRectangle(
            width=8.65,
            height=0.49,
            corner_radius=0.2,
            stroke_width=0,
            fill_color="#17253A",
            fill_opacity=1,
        ).to_edge(DOWN, buff=0.36)
        footer = Text(
            "Evidence is authoritative  ·  Missing evidence means unassessed, not deficient",
            font=font,
            font_size=14,
            color="#C5D1E1",
        ).move_to(footer_box)
        self.add(footer_box, footer)
