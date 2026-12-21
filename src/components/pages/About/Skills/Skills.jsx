import React from 'react';
import SkillItem from './SkillItem';
import { usePortfolioData } from '../../../../context/PortfolioContext';

const Skills = () => {
  const { skills } = usePortfolioData();
  return (
    <section className="skills-section" aria-labelledby="skills-heading">
      <div className="skills-heading">
        <div>
          <p className="skills-eyebrow">Core toolkit</p>
          <h3 id="skills-heading">Skills</h3>
        </div>
        <span className="skills-count">{skills.length} specialties</span>
      </div>
      <p className="skills-summary">
        A practical mix of frontend technologies and delivery tools used to build
        thoughtful, production-ready experiences.
      </p>
      <div className="skills-list">
        {skills.map((skill) => (
          <SkillItem skill={skill} key={skill.id} />
        ))}
      </div>
    </section>
  );
};

export default Skills;
