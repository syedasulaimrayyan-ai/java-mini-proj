# Vercel Container Runtime image: builds the Spring Boot jar, then runs it on port 80.
FROM maven:3.9.9-eclipse-temurin-21 AS build
WORKDIR /build
COPY pom.xml .
RUN mvn -B -q dependency:go-offline
COPY src ./src
RUN mvn -B -q -DskipTests package

FROM eclipse-temurin:21-jre
WORKDIR /app
COPY --from=build /build/target/smartbin-1.0.0.jar app.jar
ENV SPRING_PROFILES_ACTIVE=vercel \
    JAVA_TOOL_OPTIONS="-XX:MaxRAMPercentage=70 -XX:+UseSerialGC"
EXPOSE 80
CMD ["java", "-jar", "app.jar"]
