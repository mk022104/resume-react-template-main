import React from "react";
import ProgressBar from "@ramonak/react-progress-bar";
import "./SkillItem.css";

const SkillItem = (props) => {
  const { title, percentage } = props.skill;
  const numericPercentage = Number.parseInt(percentage, 10);
  return (
    <article className="skill-item">
      <div className="skill-item__header">
        <h4>{title}</h4>
        <span>{percentage}</span>
      </div>
      <div
        className="skill-meter"
        role="meter"
        aria-label={`${title} proficiency`}
        aria-valuemin="0"
        aria-valuemax="100"
        aria-valuenow={numericPercentage}
        aria-valuetext={percentage}
      >
        <ProgressBar
          completed={numericPercentage}
          bgColor="#6366f1"
          baseBgColor="transparent"
          height="8px"
          borderRadius="9999px"
          labelAlignment="none"
          transitionDuration="1.15s"
          transitionTimingFunction="ease-in-out"
          animateOnRender
          className="skill-progressbar"
          barContainerClassName="skill-progress-track"
          labelClassName="skill-progress-label"
        />
      </div>
    </article>
  );
};

export default SkillItem;
