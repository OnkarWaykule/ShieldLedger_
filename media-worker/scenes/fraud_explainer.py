"""Isolated Manim explainer scene for ShieldLedger fraud risk signals."""

from manim import BLUE, GREEN, RED, WHITE, Create, FadeIn, Scene, Text, VGroup, Write


class FraudSignalsExplainer(Scene):
    """Animate how ShieldLedger engineered features detect balance anomalies."""

    def construct(self) -> None:
        title = Text("ShieldLedger: Derived Risk Signals", font_size=36, color=BLUE)
        self.play(Write(title))
        self.play(title.animate.to_edge(direction=[0, 1, 0]))

        lines = VGroup(
            Text("1. balanceDiffOrig = oldbalanceOrg - newbalanceOrig", font_size=24, color=WHITE),
            Text("2. origError = balanceDiffOrig - amount", font_size=24, color=GREEN),
            Text("3. isOrigDrained = (oldbalanceOrg > 0) & (newbalanceOrig == 0)", font_size=24, color=RED),
        ).arrange(direction=[0, -1, 0], aligned_edge=[-1, 0, 0], buff=0.5)

        self.play(FadeIn(lines, shift=[0, 0.3, 0]))
        self.wait(2)
