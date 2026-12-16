---
title: VIS Reviewer Expertise Descriptors
description: Explore IEEE VIS paper submission reviewer expertise descriptors to accurately classify your research. Ensure your paper is reviewed by the right area and experts.
layout: /src/layouts/PageLayout.astro
active_nav: "Contribute"
sidebar: call-for-participation
contact: papers@ieeevis.org
---

## Contents

- [Summary](#summary)
- [History](#history)
- [Descriptor Use](#descriptor-use)
- [Descriptor](#descriptors)

## Summary

- This document describes the reviewer expertise descriptors (previously known as "keywords") used by IEEE VIS since 2020 for the submission process
- Descriptors are meant to support matching of papers to reviewers
- Authors should use descriptors differently than in years before 2020:
  - Authors **should** check descriptors to **indicate expertise** required to review their submitted paper.
  - They **should NOT** check all descriptors necessary to describe the content of their submitted paper.
- Reviewers use the descriptors to rate their expertise, as in the years before. **New for 2027:** this year there is a maximum number of points that can be allocated to ensure reviewers select the most meaningful descriptors.

## Descriptor Use

Descriptors in the paper submission and review system (PCS) are meant to help match papers to the most appropriate reviewers. PCS uses an algorithm that tries to suggest reviewers for papers based on the expertise descriptors reviewers provided and based on the descriptors selected for each paper. Below we give advice on how descriptors should be used by authors and reviewers to ensure the best matches.

### For authors

When submitting a paper in the submission system, the corresponding author will have to select descriptors to describe the expertise required to review their paper. Note that this is a change from the descriptor usage pre-2020 where authors were asked to describe the content of their paper. Instead, authors should imagine that the list of descriptors is preceded by the following phrase:

_“A reviewer judging my work should have expertise related to...”_

Authors can choose **any number of descriptors** to define required expertise. Descriptors can also be combined to describe a specific required expertise (see examples below).

Authors can also provide **additional descriptors** in using the available text fields. These additional descriptors cannot be taken into account to recommend a paper automatically to potential reviewers with the selected expertise but they might be used during manual assignments and will be used to collect data for future iterations on the descriptor set.

For junior authors we strongly suggest consulting with their advisor about the most appropriate descriptors to choose.

### For reviewers

A reviewer should imagine preceding each descriptor by the phrase:

_“I have the following level of expertise related to...”_

and then **for each descriptor** select an expertise rating among four options:

- **Expert:** I am an expert in topics covered by this descriptor. I can provide guidance, troubleshoot and answer questions related to this descriptor or contexts where it is used. **(5 points)**
- **Competent:** I feel competent to give input as a reviewer on at least some topics covered by this descriptor. I understand and can discuss topics related to this descriptor. **(2 points)**
- **Limited:** I have limited experience and knowledge related to the descriptor. I can give some advice as a reviewer but not about specific details. **(1 point)**
- **None:** I have not published on or read enough papers related to the descriptor to feel comfortable giving advice as a reviewer. **(0 points)**

Reviewers have a maximum of **75 points** to distribute among descriptors. This budget is intended to balance both your **knowledge** and **willingness** to review in this expertise area.

Reviewers can also specify **additional expertise descriptors** in provided text fields. These additional descriptors cannot be taken into account by the paper-matching algorithm and, therefore, will not be used to automatically recommend papers to a reviewer but paper chairs and PC members might take them into account for manual assignments from papers to reviewers and they will be used to collect data on future iterations of the descriptor set.

## Descriptors

Please see PCS for the updated list of descriptors.

<!--
Following is the complete list of descriptors with a description for each:

### Data Types and Their Use in Visualization and Visual Analytics

- **Geospatial Data** (Geospatial): data with geospatial (lat/lon) locations or trajectories
- **Graph/Network and Tree Data** (Network): data with network (node/link) or tree/hierarchy structure
- **High-dimensional Data** (HD): data with a large number of dimension columns (features/attributes) that requires extra effort to process
- **Data Models** (Models): the structure of statistical and simulation models, model results and outputs, and the parameter spaces of model inputs as for example in machine learning
- **Scalar Field Data** (Scalar): spatial/volume data with one or more scalar variables
- **Image and Video Data** (ImageVideo): imagery data in the form of stills or video
- **Tabular Data** (Tabular): tables of row/column data with a moderate number of columns that are directly represented
- **Temporal Data** (Time): data that has a temporal component (e.g. time series, time-oriented data, events, time-varying data, trajectories over time...)
- **Text/Document Data** (Text): data in the form of text or documents
- **Vector and Tensor Field Data** (Vector_Tensor): spatial data containing vector and tensor fields
- **Other Data** (OtherData): a data type that does not reasonably fit into any other category
- **DataType Agnostic** (NAData): no special expertise on data types is required for my paper

### Intended Contributions to Visualization and Visual Analytics

#### General Contributions

- **Algorithms** (Algorithm): the design or implementation of data analysis/visualization algorithms
- **Data Abstractions and Types** (DataAbstr): the process of reducing a particular body of data to a simplified representation and/or improvements or new uses of datasets/-types
- **Datasets** (Datasets): contributing new datasets for benchmarking or understanding techniques / the field itself
- **Deployment** (Deployment): deployment of tools/techniques "in the wild"
- **Methodologies** (Methodology): methodologies for visualization incl. design, evaluation, processes, collaboration, ...
- **Application Motivated Visualization** (Application): applying, adapting, or creating novel visualization techniques to address specific challenges presented by real-world applications; incl. design studies
- **Guidelines** (Guidelines): deriving or applying guidelines for design and use of visualization & visual analytics techniques
- **Interaction Design** (Interaction): the design of interaction techniques and/or interaction design methodologies and practices for any interaction modalities (touch, pen, mouse, speech, proxemics, ...)
- **Process/Workflow Design** (Workflow): designing, developing, evaluating, or improving data analysis workflows
- **Software Architecture, Toolkit/Library, Language** (System): designing/implementing novel platforms/libraries/toolkits for developing or testing
- **Software Prototype** (Software): writing or analyzing concrete implementations of tools / systems / applications
- **State-of-the-art Survey** (STAR): conducting, structuring, and writing systematic literature reviews
- **Task Abstractions & Application Domains** (Domain_Task): the practice of eliciting domain or task abstractions and challenges from specific application domains
- **Taxonomy, Models, Frameworks, Theory** (Theory): deriving systematic characterizations of a particular space (e.g. design space, taxonomy of techniques), novel abstractions of concepts, discussions of formalisms
- **Visual Representation Design** (VisDesign): designing data visualization / visual representations and/or practices/processes of visualization design
- **Other Contribution** (OtherContrib): a contribution type that does not reasonably fit in any other category

#### Evaluation Contributions

- **Computational Benchmark Studies** (CompBenchmark): design/conducting/analysis of computational benchmark studies that for example compare performance results from running implemented techniques/algorithms
- **Human-Subjects Qualitative Studies** (HumanQual): design/conducting/analysis of qualitative empirical studies involving human participants
- **Human-Subjects Quantitative Studies** (HumanQuant): design/conducting/analysis of quantitative empirical studies involving human participants

### Application Areas for Visualization and Visual Analytics

- **Computing: Software, Networks, Security, Performance Engr., Distr. Systems, Databases** (CompSystems): applications to the general computing domain incl. software, networks, security, databases, visualization (Vis4Vis) etc.
- **Life Sciences, Health, Medicine, Biology, Bioinformatics, Genomics** (LifeBio): applications to the life sciences: incl. medicine, biology, bioinformatics, genomics, health informatics, or others
- **Machine Learning, Statistics, Modelling, and Simulation Applications** (MLStatsModel): applications to machine learning, statistics, modelling, or simulation applications (note: find ML for VIS under "Techniques" below)
- **Physical & Environmental Sciences, Engineering, Mathematics** (ScienceEngr): applications to physical & environmental sciences, engineering, or mathematics
- **Social Science, Education, Humanities, Journalism, Intelligence Analysis, Knowledge Work** (SocHum): applications to the social sciences, education, and humanities incl. knowledge work such as intelligence analysis
- **Other Application Areas** (OtherApp): applications to an application area that does not reasonably fit in any other category
- **Domain Agnostic** (NAApp): no special expertise on application areas is required for my paper

### Visualization and Visual Analytics Related Topics and Techniques

#### Human Factors

- **Collaboration** (Collab): collaborative data analysis, collaborative workflows, and theories of collaboration
- **Color** (Color): the use of color in visualization
- **Communication/Presentation, Storytelling** (Storytelling): using visualization to communicate or present a narrative or story from data
- **Data Analysis, Reasoning, Problem Solving, and Decision Making** (AnalyzeDecide): support of analytical reasoning, problem solving, decision-making, analysis workflows, and other related cognitive processes
- **General Public** (GenPublic): the design and dissemination of tools for/to the general public / communication to the general public or mass audiences
- **Mixed Initiative Human-Machine Analysis** (MixedInit): balancing computational and human effort for data analysis
- **Perception & Cognition** (Perception): perception and cognition
- **Personal Visualization, Personal Visual Analytics** (PersonalVis): design of interactive visual representations for use in a personal context; analytical reasoning by visual representations for use in a personal context

#### Stats & Math, Machine Learning, Data Management Methods & Algorithms

- **Data Clustering and Aggregation** (ClusterAgg): algorithmic and visualization approaches for aggregating or clustering data
- **Data Management, Processing, Wrangling** (DataMgmt): steps for cleaning, processing, and managing data
- **Dimensionality Reduction** (DimRed): the use of / techniques for reducing the number of variables under consideration
- **Feature Detection, Extraction, Tracking & Transformation** (Features): methods for finding, detecting, mining, extracting, retrieving, transforming, discovering and tracking data, features, patterns, knowledge
- **Large-Scale Data Techniques** (BigData): techniques specific to handling large amounts of data
- **Machine Learning Techniques** (ML): the use of machine learning in visualization / visual analytics
- **Mathematical Foundations & Numerical Methods** (Math): mathematical foundations and numerical methods and their use

#### Spatial Field Methods & Algorithms

- **Computational Topology-based Techniques** (CompTop): computational topology and/or topological abstractions and their use
- **Isosurface Techniques** (Isosurfaces): extraction and use of isosurfaces and generalizations
- **Vector, Tensor & Flow Visualization** (Flow): techniques for vector fields, tensor flow, tractography, and fluid mechanics
- **Volume Rendering** (Volumes): rendering techniques and algorithms for direct visualization of volumetric data

#### General Visualization Methods

- **Animation and Motion-related Techniques** (Motion): methods using animation or other forms for the display of motion
- **Art & Graphic Design** (Art): data art, art practice, art-science collaboration, graphic design practice, ...
- **Cartography, Maps** (Maps): design and use of maps and mapping technology
- **Charts, Diagrams, and Plots** (Charts): statistical graphics such as charts, diagrams, or plots (line/bar charts, etc.)
- **Comparison and Similarity** (Comparison): methods for visual comparison or determining similarity
- **Computer Graphics Techniques** (Graphics): techniques from the field of computer graphics, including raycasting, illustrative / non-photorealistic rendering, etc.
- **Coordinated and Multiple Views** (MultiView): linked views, multiple views, coordinated views, coordinated multiple views, or coupled views
- **Image and Signal Processing** (ImageProcessing): image and signal processing methods
- **Mobile, AR/VR/Immersive, Specialized Input/Display Hardware** (Displays): specialized interaction and display techniques and hardware (mobile, caves, heads-up displays, physicalization, tangibles,... and combinations of devices)
- **Multi-Resolution and Level of Detail Techniques** (MultiRes): visualization techniques for showing multiple levels of detail and resolution, including focus+context
- **Specific Computing and Rendering Hardware** (Hardware): how to use specific computing or rendering hardware for visualization (CPU/GPU clusters, etc)
- **Uncertainty Visualization** (Uncertainty): visually communicating uncertainty (of data, models, algorithmic results, or the visualization process)
- **OtherTopic**: a visualization/visual analytics related topic/technique that does not reasonably fit in any category above

-->
