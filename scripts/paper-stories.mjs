export const stories = {
  "brain-dit": {
    name: "Brain-DiT",
    venue: "MICCAI 2026",
    accent: "#007e78",
    question: "What does a model learn about brain activity as it removes noise from fMRI?",
    paper: "https://arxiv.org/abs/2604.12683",
    code: "https://github.com/REDMAO4869/Brain-DiT",
    gif: "brain-dit-two-page.gif",
    steps: [
      ["Denoising as pretraining", "Recover the signal beneath the noise",
        "Add noise to regional fMRI signals from different brain states. The model learns to recover their structure, using the noise level and available metadata such as age and sex."],
      ["Inside the denoiser", "Read the features inside the DiT",
        "A diffusion transformer (DiT) transforms the noisy input through successive layers. The cleaned signal is the training goal. The intermediate activations are the representations we keep."],
      ["Noise levels and layers", "Collect a bank of representations",
        "Give the same scan to the pretrained DiT at several noise levels. Read out several layers each time. Each row shows a noise level and each column a layer, so the scan now has multiple representations."],
      ["Task-specific pooling", "Learn which features to use",
        "A learned aggregator combines the features for each prediction. Age prediction favored finer detail, while classification on ADNI relied more on broad patterns."]
    ],
    result: "Denoising teaches more than reconstruction",
    evidence: "Pretraining covered 349,898 sessions from 24 datasets spanning rest, tasks, naturalistic viewing, disease and sleep. On seven downstream tasks, the study compared pretraining objectives and measured how metadata conditioning affected transfer.",
    note: "Schematic of regional signals and hidden features, not measured voxel activity."
  },
  brainworld: {
    name: "BrainWorld",
    venue: "NeurIPS 2026",
    accent: "#235fc3",
    question: "Can a model generate a plausible continuation of a person's brain activity?",
    paper: "https://arxiv.org/abs/2606.17742",
    code: "https://github.com/REDMAO4869/BrainWorld",
    gif: "brainworld-complete-v7-web.gif",
    steps: [
      ["Conditional generation", "Generate one possible future",
        "Structural MRI provides the person's anatomy. Functional connectivity (FC) describes how regions fluctuated together in the recent past. These two conditions guide the generation of future whole-brain activity."],
      ["Training on real windows", "Learn from a known future",
        "During training, a variational autoencoder compresses a recorded future window. Noise is added in this latent space. A conditional transformer learns to recover the clean latent using anatomy and past FC."],
      ["Sampling from noise", "Generate 40 new fMRI frames",
        "At generation time there is no recorded future to start from. Begin with random noise, denoise it under the same two conditions, then decode the latent into a new 40-frame window."],
      ["Autoregressive rollout", "Use each window to generate the next",
        "Keep anatomy fixed. After each 40-frame window, update FC using generated activity. This new context guides the next sample. The study evaluated sequences up to 400 frames."]
    ],
    result: "How far can a prediction run?",
    evidence: "The study used 22 datasets for development and evaluation. It examined how errors grew over longer sequences and whether generated examples helped downstream prediction. A sample represents a possible continuation, not a recording of the future.",
    note: "Illustrative generation sequence, not a participant recording or a model output."
  },
  brainsaber: {
    name: "BrainSaber",
    venue: "arXiv 2026",
    accent: "#7446b3",
    question: "What information do two regions share, provide separately or reveal only together?",
    gif: "brainsaber-framework-en.gif",
    steps: [
      ["Information decomposition", "Split the information flow",
        "Two sources can help reconstruct a hidden signal in different ways. The blade separates four components: redundancy, information unique to A or to B, and synergy."],
      ["Three reconstruction probes", "Keep the target fixed",
        "Train a model to reconstruct missing activity, then freeze it. Reveal A alone, B alone and finally A with B. Compare reconstruction of the same hidden target against an all-masked baseline."],
      ["Redundancy, uniqueness and synergy", "Which sources recover the target?",
        "If A and B each work alone, the information is redundant. If just one works alone, it is unique to that source. Synergy means neither works alone but the two succeed together."],
      ["Information-guided atlas", "From predictive roles to parcels",
        "Combine these information profiles into a graph. Spectral embedding and spatial clustering group neighboring locations with similar predictive roles into connected parcels."]
    ],
    result: "How do information roles shape the atlas?",
    evidence: "The atlas combines the organization of information flow, redundancy and shared partners, while reducing the weight of highly unique links. Reconstruction measures predictive utility, not causal influence.",
    note: "The blade illustrates decomposition. The six colored regions are schematic, not a fitted atlas."
  }
};
