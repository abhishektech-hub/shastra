package in.shastra;

import org.springframework.beans.factory.annotation.Value;
import org.springframework.stereotype.Service;
import org.springframework.web.client.RestClient;
import org.springframework.web.client.RestClientResponseException;

import java.util.List;
import java.util.Map;

@Service
public class AiService {

    @Value("${ai.api-key:}")
    private String apiKey;

    @Value("${ai.base-url:https://generativelanguage.googleapis.com/v1beta}")
    private String baseUrl;

    @Value("${ai.model:gemini-3.8-flash}")
    private String model;

    @Value("${groq.api-key:}")
    private String groqApiKey;

    @Value("${groq.model:openai/gpt-oss-20b}")
    private String groqModel;

    private static final String SYSTEM_PROMPT =
            "You are Shastra, a helpful student assistant. "
            + "Explain study and coding topics clearly using beginner-friendly language. "
            + "For health questions, provide general educational information only.";

    public String reply(String message) { return reply(message, null, null); }

    public String reply(String message, String imageData, String imageMimeType) {

        if (message == null || message.isBlank()) {
            return "Please type a question first.";
        }

        if (!apiKey.isBlank()) {
            try {
                RestClient geminiClient = RestClient.builder()
                        .baseUrl(baseUrl)
                        .defaultHeader("x-goog-api-key", apiKey)
                        .build();

                List<Map<String, Object>> parts = new java.util.ArrayList<>();
                parts.add(Map.of("text", message));
                if (imageData != null && !imageData.isBlank()) {
                    String base64 = imageData.substring(imageData.indexOf(',') + 1);
                    parts.add(Map.of("inlineData", Map.of(
                            "mimeType", imageMimeType == null ? "image/jpeg" : imageMimeType,
                            "data", base64
                    )));
                }
                Map<String, Object> body = Map.of(
                        "systemInstruction", Map.of(
                                "parts", List.of(Map.of("text", SYSTEM_PROMPT))
                        ),
                        "contents", List.of(Map.of("parts", parts))
                );

                Map<?, ?> response = generateGeminiWithRetry(geminiClient, body);
                String answer = extractGeminiAnswer(response);

                if (answer != null && !answer.isBlank()) {
                    return answer;
                }

                System.err.println("Gemini returned an empty answer; trying Groq backup.");

            } catch (RestClientResponseException ex) {
                int status = ex.getStatusCode().value();
                System.err.println("Gemini API request failed with HTTP "
                        + status + ": " + ex.getStatusText());

                if (status != 429 && status < 500) {
                    return "Gemini couldn't process the request (HTTP " + status
                            + "). Please check the Gemini API settings.";
                }

                System.err.println("Gemini is temporarily unavailable; trying Groq backup.");

            } catch (Exception ex) {
                System.err.println("Gemini request failed: " + ex.getMessage()
                        + ". Trying Groq backup.");
            }
        } else {
            System.err.println("Gemini API key is not configured; trying Groq backup.");
        }

        if (groqApiKey.isBlank()) {
            return "Gemini is temporarily busy and the Groq backup key is not configured.";
        }

        try {
            RestClient groqClient = RestClient.builder()
                    .baseUrl("https://api.groq.com/openai/v1")
                    .defaultHeader("Authorization", "Bearer " + groqApiKey)
                    .build();

            Object userContent = message;
            if (imageData != null && !imageData.isBlank()) {
                String base64 = imageData.substring(imageData.indexOf(',') + 1);
                userContent = List.of(
                        Map.of("type", "text", "text", message),
                        Map.of("type", "image_url", "image_url", Map.of(
                                "url", "data:" + (imageMimeType == null ? "image/jpeg" : imageMimeType) + ";base64," + base64
                        ))
                );
            }
            Map<String, Object> body = Map.of(
                    "model", groqModel,
                    "messages", List.of(
                            Map.of("role", "system", "content", SYSTEM_PROMPT),
                            Map.of("role", "user", "content", userContent)
                    )
            );

            Map<?, ?> response = groqClient.post()
                    .uri("/chat/completions")
                    .body(body)
                    .retrieve()
                    .body(Map.class);

            String answer = extractGroqAnswer(response);

            if (answer == null || answer.isBlank()) {
                return "The backup AI provider returned an empty response. Please try again.";
            }

            return answer;

        } catch (RestClientResponseException ex) {
            System.err.println("Groq backup failed with HTTP "
                    + ex.getStatusCode().value() + ": " + ex.getStatusText());
            return "Gemini is busy and the backup AI provider is unavailable right now. Please try again shortly.";

        } catch (Exception ex) {
            System.err.println("Groq backup request failed: " + ex.getMessage());
            return "Gemini is busy and Shastra couldn't reach its backup AI provider. Please try again shortly.";
        }
    }

    private Map<?, ?> generateGeminiWithRetry(
            RestClient client,
            Map<String, Object> body) {

        // Make only one Gemini attempt. If it is temporarily unavailable,
        // reply() immediately switches to the Groq backup provider.
        return client.post()
                .uri("/models/{model}:generateContent", model)
                .body(body)
                .retrieve()
                .body(Map.class);
    }

    private String extractGeminiAnswer(Map<?, ?> response) {
        if (response == null) {
            return null;
        }

        List<?> candidates = (List<?>) response.get("candidates");
        if (candidates == null || candidates.isEmpty()) {
            return null;
        }

        Map<?, ?> candidate = (Map<?, ?>) candidates.get(0);
        Map<?, ?> content = (Map<?, ?>) candidate.get("content");
        if (content == null) {
            return null;
        }

        List<?> parts = (List<?>) content.get("parts");
        if (parts == null) {
            return null;
        }

        StringBuilder answer = new StringBuilder();
        for (Object item : parts) {
            if (item instanceof Map<?, ?> part) {
                Object text = part.get("text");
                if (text instanceof String textValue) {
                    answer.append(textValue);
                }
            }
        }
        return answer.toString();
    }

    private String extractGroqAnswer(Map<?, ?> response) {
        if (response == null) {
            return null;
        }

        List<?> choices = (List<?>) response.get("choices");
        if (choices == null || choices.isEmpty()) {
            return null;
        }

        Map<?, ?> choice = (Map<?, ?>) choices.get(0);
        Map<?, ?> message = (Map<?, ?>) choice.get("message");
        if (message == null) {
            return null;
        }

        Object content = message.get("content");
        return content instanceof String text ? text : null;
    }
}
